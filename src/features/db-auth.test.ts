import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { getDb, hashPassword, resetDbForTest } from "./db.server";
import { verifyPassword } from "./auth.server";

describe("Local SQLite database and password security", () => {
  let tempDir: string;
  let originalLocalDbPath: string | undefined;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), "maggi-db-test-"));
    originalLocalDbPath = process.env["LOCAL_DB_PATH"];
    process.env["LOCAL_DB_PATH"] = join(tempDir, "test-maggi.db");
    resetDbForTest();
  });

  afterAll(async () => {
    await resetDbForTest();
    if (originalLocalDbPath === undefined) {
      delete process.env["LOCAL_DB_PATH"];
    } else {
      process.env["LOCAL_DB_PATH"] = originalLocalDbPath;
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("initializes local SQLite database with default product and settings", async () => {
    const db = await getDb();
    expect(db.backend).toBe("sqlite");

    const settings = await db.queryOne<{ business_name: string; accepting_orders: number }>(
      `SELECT business_name, accepting_orders FROM business_settings WHERE id = 1`,
    );
    expect(settings?.business_name).toBe("Maggi Express");
    expect(Number(settings?.accepting_orders)).toBe(1);

    const product = await db.queryOne<{ name: string; price: number }>(
      `SELECT name, price FROM products LIMIT 1`,
    );
    expect(product?.name).toBe("Chicken Maggi");
    expect(Number(product?.price)).toBe(150);
  });

  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("Secret123!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(hash).not.toContain("Secret123!");
    expect(verifyPassword("Secret123!", hash)).toBe(true);
    expect(verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("supports admin password change, customer password reset, and business records", async () => {
    const db = await getDb();
    const now = new Date().toISOString();
    const adminId = randomUUID();
    const customerId = randomUUID();

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Owner', '', '', '', ?, ?)`,
        [adminId, "owner@test.local", hashPassword("AdminPass1"), now, now, now],
      );
      await tx.execute(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'admin')`, [
        randomUUID(),
        adminId,
      ]);
      await tx.execute(
        `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Student', '9876543210', 'Hostel A', '101', ?, ?)`,
        [customerId, "student@test.local", hashPassword("StudentPass1"), now, now, now],
      );
      await tx.execute(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'user')`, [
        randomUUID(),
        customerId,
      ]);
    });

    // Change admin password
    const newAdminHash = hashPassword("NewAdminPass2");
    await db.execute(`UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?`, [
      newAdminHash,
      now,
      adminId,
    ]);
    await db.execute(
      `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
       VALUES (?, 'password_change', 'Admin password updated', 'Owner changed password', NULL, ?, ?, ?)`,
      [randomUUID(), adminId, adminId, now],
    );

    const updatedAdmin = await db.queryOne<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = ?`,
      [adminId],
    );
    expect(verifyPassword("NewAdminPass2", updatedAdmin?.password_hash ?? "")).toBe(true);
    expect(verifyPassword("AdminPass1", updatedAdmin?.password_hash ?? "")).toBe(false);

    // Reset customer password and log daily business record
    await db.execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [
      hashPassword("TempReset99"),
      customerId,
    ]);
    await db.execute(
      `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
       VALUES (?, 'expense', 'Chicken stock purchase', 'Bought 2kg fresh chicken', 480, NULL, ?, ?)`,
      [randomUUID(), adminId, now],
    );

    const updatedCustomer = await db.queryOne<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = ?`,
      [customerId],
    );
    expect(verifyPassword("TempReset99", updatedCustomer?.password_hash ?? "")).toBe(true);

    const records = await db.query<{ record_type: string; title: string; amount: number | null }>(
      `SELECT record_type, title, amount FROM business_records ORDER BY created_at DESC`,
    );
    expect(records.some((r) => r.record_type === "password_change")).toBe(true);
    expect(records.some((r) => r.record_type === "expense" && Number(r.amount) === 480)).toBe(true);
  });
});
