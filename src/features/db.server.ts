import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";

export type SqlParam = string | number | null;

export type DbBackend = "sqlite" | "vercel-tmp-sqlite" | "turso" | "postgres";

export interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  execute(sql: string, params?: SqlParam[]): Promise<void>;
}

export interface SqlClient extends SqlExecutor {
  backend: DbBackend;
  locationLabel: string;
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close?: () => Promise<void> | void;
}

/** Convert `?` placeholders outside single-quoted SQL literals to `$1, $2, ...` for Postgres. */
function toPostgresPlaceholders(sql: string): string {
  let out = "";
  let index = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === "?" && !inSingleQuote) {
      out += `$${index++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

async function createSqliteClient(filePath: string, backend: DbBackend): Promise<SqlClient> {
  const { DatabaseSync } = await import("node:sqlite");
  if (filePath !== ":memory:") {
    mkdirSync(dirname(filePath), { recursive: true });
  }
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");

  const makeExecutor = (): SqlExecutor => ({
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      return stmt.all(...params) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = [],
    ): Promise<T | null> {
      const rows = (await this.query<T>(sql, params)) as T[];
      return rows[0] ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<void> {
      const stmt = db.prepare(sql);
      stmt.run(...params);
    },
  });

  const rootExec = makeExecutor();
  return {
    backend,
    locationLabel:
      backend === "vercel-tmp-sqlite"
        ? "Vercel Temporary (/tmp/maggi-express.db)"
        : `Local SQLite (${process.env["LOCAL_DB_PATH"] || "./data/maggi-express.db"})`,
    ...rootExec,
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      db.exec("BEGIN IMMEDIATE;");
      try {
        const result = await fn(rootExec);
        db.exec("COMMIT;");
        return result;
      } catch (error) {
        try {
          db.exec("ROLLBACK;");
        } catch {
          // ignore rollback error
        }
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}

async function createPostgresClient(connectionString: string): Promise<SqlClient> {
  const postgresMod = await import("postgres");
  const postgres = postgresMod.default;
  const sqlClient = postgres(connectionString, {
    max: 5,
    prepare: false,
  });

  const wrapSql = (runner: typeof sqlClient): SqlExecutor => ({
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const pgSql = toPostgresPlaceholders(sql);
      const rows = await runner.unsafe(pgSql, params as (string | number | null)[]);
      return Array.from(rows) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = [],
    ): Promise<T | null> {
      const rows = await this.query<T>(sql, params);
      return rows[0] ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<void> {
      const pgSql = toPostgresPlaceholders(sql);
      await runner.unsafe(pgSql, params as (string | number | null)[]);
    },
  });

  const rootExec = wrapSql(sqlClient);
  return {
    backend: "postgres",
    locationLabel: "Postgres Cloud Database",
    ...rootExec,
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      return sqlClient.begin(async (tx) => {
        const txExec = wrapSql(tx as unknown as typeof sqlClient);
        return fn(txExec);
      }) as Promise<T>;
    },
  };
}

type TursoArg =
  | { type: "null" }
  | { type: "text"; value: string }
  | { type: "float"; value: number }
  | { type: "integer"; value: string };

function encodeTursoArg(value: SqlParam): TursoArg {
  if (value === null) return { type: "null" };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { type: "integer", value: String(value) }
      : { type: "float", value };
  }
  return { type: "text", value: String(value) };
}

function decodeTursoValue(cell: { type?: string; value?: unknown } | undefined): unknown {
  if (!cell || cell.type === "null") return null;
  if (cell.type === "integer") return Number(cell.value);
  if (cell.type === "float") return Number(cell.value);
  return cell.value ?? null;
}

async function createTursoClient(rawUrl: string, authToken?: string): Promise<SqlClient> {
  const baseUrl = rawUrl.replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
  const endpoint = `${baseUrl}/v2/pipeline`;

  const callPipeline = async (
    requests: Array<
      { type: "execute"; stmt: { sql: string; args: TursoArg[] } } | { type: "close" }
    >,
    baton?: string,
  ) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (authToken) headers["authorization"] = `Bearer ${authToken}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(baton ? { baton, requests } : { requests }),
    });
    if (!res.ok) {
      throw new Error(`Turso database error (${res.status})`);
    }
    return (await res.json()) as {
      baton?: string | null;
      results: Array<{
        type: "ok" | "error";
        error?: { message?: string };
        response?: {
          result?: {
            cols?: Array<{ name: string }>;
            rows?: Array<Array<{ type?: string; value?: unknown }>>;
          };
        };
      }>;
    };
  };

  const makeExecutor = (
    getBaton?: () => string | undefined,
    setBaton?: (b?: string) => void,
  ): SqlExecutor => ({
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const baton = getBaton?.();
      const payload = await callPipeline(
        [
          {
            type: "execute",
            stmt: { sql, args: params.map(encodeTursoArg) },
          },
          ...(baton ? [] : [{ type: "close" as const }]),
        ],
        baton,
      );
      if (setBaton) setBaton(payload.baton ?? undefined);
      const first = payload.results[0];
      if (!first || first.type === "error") {
        throw new Error(first?.error?.message || "Database query failed");
      }
      const cols = first.response?.result?.cols ?? [];
      const rows = first.response?.result?.rows ?? [];
      return rows.map((row) => {
        const obj: Record<string, unknown> = {};
        cols.forEach((col, idx) => {
          obj[col.name] = decodeTursoValue(row[idx]);
        });
        return obj as T;
      });
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = [],
    ): Promise<T | null> {
      const rows = await this.query<T>(sql, params);
      return rows[0] ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<void> {
      await this.query(sql, params);
    },
  });

  const rootExec = makeExecutor();
  return {
    backend: "turso",
    locationLabel: "Turso Cloud Database",
    ...rootExec,
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      let baton: string | undefined;
      const beginRes = await callPipeline([
        { type: "execute", stmt: { sql: "BEGIN IMMEDIATE", args: [] } },
      ]);
      const beginFirst = beginRes.results[0];
      if (!beginFirst || beginFirst.type === "error") {
        throw new Error(beginFirst?.error?.message || "Failed to begin transaction");
      }
      baton = beginRes.baton ?? undefined;
      const txExec = makeExecutor(
        () => baton,
        (next) => {
          baton = next;
        },
      );
      try {
        const result = await fn(txExec);
        await callPipeline(
          [{ type: "execute", stmt: { sql: "COMMIT", args: [] } }, { type: "close" }],
          baton,
        );
        return result;
      } catch (err) {
        try {
          await callPipeline(
            [{ type: "execute", stmt: { sql: "ROLLBACK", args: [] } }, { type: "close" }],
            baton,
          );
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
  };
}

const DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    password_updated_at TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    hostel_name TEXT NOT NULL DEFAULT '',
    room_number TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_roles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    UNIQUE (user_id, role)
  )`,
  `CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price NUMERIC(10, 2) NOT NULL CHECK (price > 0),
    image_url TEXT,
    is_available INTEGER NOT NULL DEFAULT 1,
    category TEXT NOT NULL DEFAULT 'Maggi',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS business_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    business_name TEXT NOT NULL DEFAULT 'Maggi Express',
    accepting_orders INTEGER NOT NULL DEFAULT 1,
    delivery_instructions TEXT NOT NULL DEFAULT 'Delivered directly to your hostel room.',
    contact_email TEXT NOT NULL DEFAULT 'a1n0i4ket@gmail.com',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cart_items (
    customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
    PRIMARY KEY (customer_id, product_id)
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES users(id),
    request_key TEXT NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'ONLINE')),
    payment_status TEXT NOT NULL CHECK (payment_status IN ('PAYMENT_DUE', 'PENDING', 'PAID', 'FAILED')),
    order_status TEXT NOT NULL DEFAULT 'Order Placed' CHECK (order_status IN ('Order Placed', 'Payment Pending', 'Payment Verified', 'Accepted', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled')),
    delivery_name TEXT NOT NULL,
    delivery_phone TEXT NOT NULL,
    hostel_name TEXT NOT NULL,
    room_number TEXT NOT NULL,
    delivery_instructions TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (customer_id, request_key)
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(10, 2) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id),
    provider TEXT NOT NULL,
    provider_order_id TEXT,
    provider_payment_id TEXT UNIQUE,
    amount NUMERIC(10, 2) NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_status TEXT NOT NULL,
    verified_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS order_status_history (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id),
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS business_records (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL CHECK (record_type IN ('note', 'expense', 'sale', 'stock', 'cash_register', 'password_change', 'password_reset', 'customer_created')),
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    amount NUMERIC(10, 2),
    related_user_id TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_records_created ON business_records(created_at)`,
];

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

async function seedDatabase(client: SqlClient): Promise<void> {
  for (const ddl of DDL_STATEMENTS) {
    await client.execute(ddl);
  }
  const now = new Date().toISOString();
  await client.execute(
    `INSERT INTO business_settings (id, business_name, accepting_orders, delivery_instructions, contact_email, updated_at)
     VALUES (1, 'Maggi Express', 1, 'Delivered directly to your hostel room.', ?, ?)
     ON CONFLICT (id) DO NOTHING`,
    [process.env["ADMIN_EMAIL"] || "a1n0i4ket@gmail.com", now],
  );

  const productCount = await client.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) AS cnt FROM products`,
  );
  if (Number(productCount?.cnt ?? 0) === 0) {
    await client.execute(
      `INSERT INTO products (id, name, description, price, image_url, is_available, category, created_at, updated_at)
       VALUES (?, 'Chicken Maggi', 'Hot, freshly prepared Chicken Maggi delivered to your hostel room.', 150, NULL, 1, 'Maggi', ?, ?)`,
      [randomUUID(), now, now],
    );
  }

  const secretRow = await client.queryOne<{ value: string }>(
    `SELECT value FROM app_config WHERE key = 'auth_secret'`,
  );
  if (!secretRow) {
    await client.execute(
      `INSERT INTO app_config (key, value) VALUES ('auth_secret', ?) ON CONFLICT (key) DO NOTHING`,
      [randomBytes(32).toString("hex")],
    );
  }

  const initialEmail = process.env["ADMIN_EMAIL"]?.trim().toLowerCase();
  const initialPassword = process.env["ADMIN_INITIAL_PASSWORD"];
  if (initialEmail && initialPassword && initialPassword.length >= 6) {
    const adminCount = await client.queryOne<{ cnt: number | string }>(
      `SELECT COUNT(*) AS cnt FROM user_roles WHERE role = 'admin'`,
    );
    if (Number(adminCount?.cnt ?? 0) === 0) {
      const userId = randomUUID();
      await client.execute(
        `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Business Owner', '', '', '', ?, ?)
         ON CONFLICT (email) DO NOTHING`,
        [userId, initialEmail, hashPassword(initialPassword), now, now, now],
      );
      const userRow = await client.queryOne<{ id: string }>(
        `SELECT id FROM users WHERE email = ?`,
        [initialEmail],
      );
      if (userRow) {
        await client.execute(
          `INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'admin') ON CONFLICT (user_id, role) DO NOTHING`,
          [randomUUID(), userRow.id],
        );
      }
    }
  }
}

let dbPromise: Promise<SqlClient> | undefined;

export async function getDb(): Promise<SqlClient> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const pgUrl = process.env["DATABASE_URL"] || process.env["POSTGRES_URL"];
      const tursoUrl = process.env["TURSO_DATABASE_URL"];
      const tursoToken = process.env["TURSO_AUTH_TOKEN"];

      let client: SqlClient;
      if (pgUrl) {
        client = await createPostgresClient(pgUrl);
      } else if (tursoUrl) {
        client = await createTursoClient(tursoUrl, tursoToken);
      } else if (process.env["VERCEL"] === "1" || process.env["VERCEL"] === "true") {
        client = await createSqliteClient("/tmp/maggi-express.db", "vercel-tmp-sqlite");
      } else {
        const localPath = resolve(
          process.cwd(),
          process.env["LOCAL_DB_PATH"] || "data/maggi-express.db",
        );
        client = await createSqliteClient(localPath, "sqlite");
      }

      await seedDatabase(client);
      return client;
    })().catch((err) => {
      dbPromise = undefined;
      throw err;
    });
  }
  return dbPromise;
}

export async function resetDbForTest() {
  if (dbPromise) {
    try {
      const client = await dbPromise;
      await client.close?.();
    } catch {
      // ignore close error
    }
    dbPromise = undefined;
  }
}
