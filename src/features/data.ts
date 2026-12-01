import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { randomUUID } from "node:crypto";

export interface ProductRecord {
  id: string;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  storage_path: string | null;
  is_available: boolean;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface BusinessSettingsRecord {
  id: number;
  business_name: string;
  accepting_orders: boolean;
  delivery_instructions: string;
  contact_email: string;
  updated_at: string;
}

export interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface OrderStatusHistoryRecord {
  id: string;
  order_id: string;
  old_status: string | null;
  new_status: string;
  changed_by: string | null;
  created_at: string;
}

export interface OrderRecord {
  id: string;
  customer_id: string;
  request_key: string;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
  delivery_name: string;
  delivery_phone: string;
  hostel_name: string;
  room_number: string;
  delivery_instructions: string;
  created_at: string;
  updated_at: string;
  order_items: OrderItemRecord[];
  order_status_history: OrderStatusHistoryRecord[];
}

export const getSessionState = createServerFn({ method: "GET" }).handler(async () => {
  const { getAuthenticatedUser, hasAnyAdmin } = await import("./auth.server");
  const [user, hasAdmin] = await Promise.all([getAuthenticatedUser(), hasAnyAdmin()]);
  return {
    user,
    adminSetupRequired: !hasAdmin,
  };
});

export const sessionOptions = queryOptions({
  queryKey: ["session"],
  queryFn: () => getSessionState(),
  staleTime: 10_000,
});

export const catalog = createServerFn({ method: "GET" }).handler(async () => {
  const { getDb } = await import("./db.server");
  const db = await getDb();

  const [productRows, settingsRow] = await Promise.all([
    db.query<{
      id: string;
      name: string;
      description: string;
      price: number | string;
      image_url: string | null;
      is_available: number | boolean;
      category: string;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM products ORDER BY created_at ASC LIMIT 100`),
    db.queryOne<{
      id: number;
      business_name: string;
      accepting_orders: number | boolean;
      delivery_instructions: string;
      contact_email: string;
      updated_at: string;
    }>(`SELECT * FROM business_settings WHERE id = 1`),
  ]);

  if (!settingsRow) throw new Error("Unable to load business settings");

  const products: ProductRecord[] = productRows.map((p) => ({
    ...p,
    price: Number(p.price),
    is_available: Boolean(p.is_available),
    storage_path: p.image_url,
  }));

  const settings: BusinessSettingsRecord = {
    ...settingsRow,
    id: Number(settingsRow.id),
    accepting_orders: Boolean(settingsRow.accepting_orders),
  };

  return { products, settings };
});

export const catalogOptions = queryOptions({
  queryKey: ["catalog"],
  queryFn: () => catalog(),
  staleTime: 30_000,
});

export const signInUser = createServerFn({ method: "POST" })
  .inputValidator((v: { email: string; password: string; adminOnly?: boolean }) =>
    z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(1).max(128),
        adminOnly: z.boolean().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { getDb } = await import("./db.server");
    const { verifyPassword, setSessionCookieForUser } = await import("./auth.server");
    const db = await getDb();
    const email = data.email.toLowerCase();

    const user = await db.queryOne<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
    }>(`SELECT id, email, password_hash, full_name FROM users WHERE email = ?`, [email]);

    if (!user || !verifyPassword(data.password, user.password_hash)) {
      throw new Error("Invalid email or password");
    }

    const adminRole = await db.queryOne<{ id: string }>(
      `SELECT id FROM user_roles WHERE user_id = ? AND role = 'admin'`,
      [user.id],
    );
    const isAdmin = Boolean(adminRole);

    if (data.adminOnly && !isAdmin) {
      throw new Error("This account does not have administrator access.");
    }

    await setSessionCookieForUser(user.id);
    return { id: user.id, email: user.email, full_name: user.full_name, isAdmin };
  });

export const registerUser = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      email: string;
      password: string;
      name: string;
      phone: string;
      hostel: string;
      room: string;
    }) =>
      z
        .object({
          email: z.string().trim().email().max(150),
          password: z.string().min(6).max(128),
          name: z.string().trim().min(2).max(100),
          phone: z
            .string()
            .trim()
            .regex(/^[0-9+ ()-]{10,18}$/, "Enter a valid phone number")
            .refine((val) => val.replace(/\D/g, "").length >= 10, "Enter a 10-digit phone number"),
          hostel: z.string().trim().min(1).max(100),
          room: z.string().trim().min(1).max(30),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { getDb, hashPassword } = await import("./db.server");
    const { setSessionCookieForUser } = await import("./auth.server");
    const db = await getDb();
    const email = data.email.toLowerCase();
    const now = new Date().toISOString();
    const userId = randomUUID();

    await db.transaction(async (tx) => {
      const existing = await tx.queryOne<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [
        email,
      ]);
      if (existing) throw new Error("An account with this email already exists");

      await tx.execute(
        `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          email,
          hashPassword(data.password),
          now,
          data.name,
          data.phone,
          data.hostel,
          data.room,
          now,
          now,
        ],
      );
      await tx.execute(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'user')`, [
        randomUUID(),
        userId,
      ]);
    });

    await setSessionCookieForUser(userId);
    return { id: userId, email };
  });

export const setupInitialAdmin = createServerFn({ method: "POST" })
  .inputValidator((v: { name: string; email: string; password: string }) =>
    z
      .object({
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().email().max(150),
        password: z.string().min(6).max(128),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { getDb, hashPassword } = await import("./db.server");
    const { setSessionCookieForUser } = await import("./auth.server");
    const db = await getDb();
    const email = data.email.toLowerCase();
    const now = new Date().toISOString();

    const adminId = await db.transaction(async (tx) => {
      const adminCount = await tx.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM user_roles WHERE role = 'admin'`,
      );
      if (Number(adminCount?.cnt ?? 0) > 0) {
        throw new Error("Administrator account is already configured. Sign in instead.");
      }

      const existing = await tx.queryOne<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [
        email,
      ]);
      const userId = existing?.id ?? randomUUID();
      const hashed = hashPassword(data.password);

      if (existing) {
        await tx.execute(
          `UPDATE users SET full_name = ?, password_hash = ?, password_updated_at = ?, updated_at = ? WHERE id = ?`,
          [data.name, hashed, now, now, userId],
        );
      } else {
        await tx.execute(
          `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?)`,
          [userId, email, hashed, now, data.name, now, now],
        );
      }

      await tx.execute(
        `INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'admin') ON CONFLICT (user_id, role) DO NOTHING`,
        [randomUUID(), userId],
      );

      await tx.execute(
        `UPDATE business_settings SET contact_email = ?, updated_at = ? WHERE id = 1`,
        [email, now],
      );

      await tx.execute(
        `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
         VALUES (?, 'password_change', 'Owner administrator account created', ?, NULL, ?, ?, ?)`,
        [randomUUID(), `Initial admin configured for ${email}`, userId, userId, now],
      );

      return userId;
    });

    await setSessionCookieForUser(adminId);
    return { id: adminId, email };
  });

export const signOutUser = createServerFn({ method: "POST" }).handler(async () => {
  const { clearSessionCookie } = await import("./auth.server");
  clearSessionCookie();
  return true;
});

export const changeOwnPassword = createServerFn({ method: "POST" })
  .inputValidator((v: { currentPassword: string; newPassword: string }) =>
    z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(6).max(128),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAuthUser, verifyPassword, setSessionCookieForUser } =
      await import("./auth.server");
    const { getDb, hashPassword } = await import("./db.server");
    const sessionUser = await requireAuthUser();
    const db = await getDb();

    const row = await db.queryOne<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = ?`,
      [sessionUser.id],
    );
    if (!row || !verifyPassword(data.currentPassword, row.password_hash)) {
      throw new Error("Current password is incorrect");
    }

    const now = new Date().toISOString();
    const nextHash = hashPassword(data.newPassword);
    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE users SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE id = ?`,
        [nextHash, now, now, sessionUser.id],
      );
      if (sessionUser.isAdmin) {
        await tx.execute(
          `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
           VALUES (?, 'password_change', 'Admin password updated', ?, NULL, ?, ?, ?)`,
          [
            randomUUID(),
            `Administrator (${sessionUser.email}) updated their password`,
            sessionUser.id,
            sessionUser.id,
            now,
          ],
        );
      }
    });

    await setSessionCookieForUser(sessionUser.id);
    return true;
  });

export const account = createServerFn({ method: "GET" }).handler(async () => {
  const { requireAuthUser } = await import("./auth.server");
  const { getDb } = await import("./db.server");
  const user = await requireAuthUser();
  const db = await getDb();

  const cartRows = await db.query<{
    customer_id: string;
    product_id: string;
    quantity: number | string;
    p_id: string;
    p_name: string;
    p_description: string;
    p_price: number | string;
    p_image_url: string | null;
    p_is_available: number | boolean;
    p_category: string;
  }>(
    `SELECT c.customer_id, c.product_id, c.quantity,
            p.id AS p_id, p.name AS p_name, p.description AS p_description,
            p.price AS p_price, p.image_url AS p_image_url,
            p.is_available AS p_is_available, p.category AS p_category
     FROM cart_items c
     JOIN products p ON p.id = c.product_id
     WHERE c.customer_id = ?
     ORDER BY c.product_id ASC
     LIMIT 100`,
    [user.id],
  );

  const cart = cartRows.map((row) => ({
    customer_id: row.customer_id,
    product_id: row.product_id,
    quantity: Number(row.quantity),
    products: {
      id: row.p_id,
      name: row.p_name,
      description: row.p_description,
      price: Number(row.p_price),
      image_url: row.p_image_url,
      is_available: Boolean(row.p_is_available),
      category: row.p_category,
    },
  }));

  return {
    profile: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      hostel_name: user.hostel_name,
      room_number: user.room_number,
      created_at: user.created_at,
    },
    isAdmin: user.isAdmin,
    cart,
  };
});

export const accountOptions = queryOptions({ queryKey: ["account"], queryFn: () => account() });

export const updateProfile = createServerFn({ method: "POST" })
  .inputValidator((v: { name: string; phone: string; hostel: string; room: string }) =>
    z
      .object({
        name: z.string().trim().min(2).max(100),
        phone: z
          .string()
          .trim()
          .regex(/^[0-9+ ()-]{10,18}$/, "Enter a valid phone number")
          .refine((val) => val.replace(/\D/g, "").length >= 10, "Enter a 10-digit phone number"),
        hostel: z.string().trim().min(1).max(100),
        room: z.string().trim().min(1).max(30),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAuthUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = await requireAuthUser();
    const db = await getDb();
    const now = new Date().toISOString();

    await db.execute(
      `UPDATE users SET full_name = ?, phone = ?, hostel_name = ?, room_number = ?, updated_at = ? WHERE id = ?`,
      [data.name, data.phone, data.hostel, data.room, now, user.id],
    );
    return true;
  });

export const getOrders = createServerFn({ method: "GET" })
  .inputValidator((v: { page: number; admin?: boolean }) =>
    z.object({ page: z.number().int().min(0), admin: z.boolean().optional() }).parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAuthUser, requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = data.admin ? await requireAdminUser() : await requireAuthUser();
    const db = await getDb();

    const offset = data.page * 30;
    const whereClause = data.admin ? "" : "WHERE customer_id = ?";
    const whereParams = data.admin ? [] : [user.id];

    const [countRow, orderRows] = await Promise.all([
      db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM orders ${whereClause}`,
        whereParams,
      ),
      db.query<{
        id: string;
        customer_id: string;
        request_key: string;
        total_amount: number | string;
        payment_method: string;
        payment_status: string;
        order_status: string;
        delivery_name: string;
        delivery_phone: string;
        hostel_name: string;
        room_number: string;
        delivery_instructions: string;
        created_at: string;
        updated_at: string;
      }>(`SELECT * FROM orders ${whereClause} ORDER BY created_at DESC LIMIT 30 OFFSET ?`, [
        ...whereParams,
        offset,
      ]),
    ]);

    if (orderRows.length === 0) {
      return { orders: [] as OrderRecord[], count: Number(countRow?.cnt ?? 0) };
    }

    const ids = orderRows.map((o) => o.id);
    const placeholders = ids.map(() => "?").join(", ");

    const [itemRows, historyRows] = await Promise.all([
      db.query<{
        id: string;
        order_id: string;
        product_id: string;
        product_name: string;
        quantity: number | string;
        unit_price: number | string;
        subtotal: number | string;
      }>(`SELECT * FROM order_items WHERE order_id IN (${placeholders})`, ids),
      db.query<{
        id: string;
        order_id: string;
        old_status: string | null;
        new_status: string;
        changed_by: string | null;
        created_at: string;
      }>(
        `SELECT * FROM order_status_history WHERE order_id IN (${placeholders}) ORDER BY created_at ASC`,
        ids,
      ),
    ]);

    const itemsByOrder = new Map<string, OrderItemRecord[]>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push({
        ...item,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
        subtotal: Number(item.subtotal),
      });
      itemsByOrder.set(item.order_id, list);
    }

    const historyByOrder = new Map<string, OrderStatusHistoryRecord[]>();
    for (const h of historyRows) {
      const list = historyByOrder.get(h.order_id) ?? [];
      list.push(h);
      historyByOrder.set(h.order_id, list);
    }

    const orders: OrderRecord[] = orderRows.map((o) => ({
      ...o,
      total_amount: Number(o.total_amount),
      order_items: itemsByOrder.get(o.id) ?? [],
      order_status_history: historyByOrder.get(o.id) ?? [],
    }));

    return { orders, count: Number(countRow?.cnt ?? 0) };
  });

export const ordersOptions = (page = 0, admin = false) =>
  queryOptions({
    queryKey: ["orders", page, admin],
    queryFn: () => getOrders({ data: { page, admin } }),
    refetchInterval: 20_000,
  });

export const setCart = createServerFn({ method: "POST" })
  .inputValidator((v: { product: string; quantity: number }) =>
    z.object({ product: z.string().min(1), quantity: z.number().int().min(0).max(50) }).parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAuthUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = await requireAuthUser();
    const db = await getDb();

    await db.transaction(async (tx) => {
      if (data.quantity === 0) {
        await tx.execute(`DELETE FROM cart_items WHERE customer_id = ? AND product_id = ?`, [
          user.id,
          data.product,
        ]);
        return;
      }

      const product = await tx.queryOne<{ id: string; is_available: number | boolean }>(
        `SELECT id, is_available FROM products WHERE id = ?`,
        [data.product],
      );
      if (!product || !product.is_available) {
        throw new Error("This item is currently unavailable");
      }

      await tx.execute(
        `INSERT INTO cart_items (customer_id, product_id, quantity)
         VALUES (?, ?, ?)
         ON CONFLICT (customer_id, product_id) DO UPDATE SET quantity = excluded.quantity`,
        [user.id, data.product, data.quantity],
      );
    });

    return true;
  });

export const placeOrder = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      request: string;
      method: "COD" | "ONLINE";
      delivery: { name: string; phone: string; hostel: string; room: string; instructions: string };
    }) =>
      z
        .object({
          request: z.uuid(),
          method: z.enum(["COD", "ONLINE"]),
          delivery: z.object({
            name: z.string().trim().min(2).max(100),
            phone: z
              .string()
              .regex(/^[0-9+ ()-]{10,18}$/, "Enter a valid phone number")
              .refine(
                (val) => val.replace(/\D/g, "").length >= 10,
                "Enter a 10-digit phone number",
              ),
            hostel: z.string().trim().min(1).max(100),
            room: z.string().trim().min(1).max(30),
            instructions: z.string().max(500),
          }),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    if (
      data.method === "ONLINE" &&
      (!process.env["CASHFREE_CLIENT_ID"] || !process.env["CASHFREE_CLIENT_SECRET"])
    ) {
      throw new Error(
        "Online payments are awaiting Cashfree credentials. Choose cash on delivery.",
      );
    }

    const { requireAuthUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = await requireAuthUser();
    const db = await getDb();

    return db.transaction(async (tx) => {
      const existing = await tx.queryOne<{ id: string }>(
        `SELECT id FROM orders WHERE customer_id = ? AND request_key = ?`,
        [user.id, data.request],
      );
      if (existing) return existing.id;

      const settings = await tx.queryOne<{ accepting_orders: number | boolean }>(
        `SELECT accepting_orders FROM business_settings WHERE id = 1`,
      );
      if (!settings || !settings.accepting_orders) {
        throw new Error("Ordering is temporarily paused");
      }

      const cartRows = await tx.query<{
        product_id: string;
        quantity: number | string;
        name: string;
        price: number | string;
        is_available: number | boolean;
      }>(
        `SELECT c.product_id, c.quantity, p.name, p.price, p.is_available
         FROM cart_items c
         JOIN products p ON p.id = c.product_id
         WHERE c.customer_id = ?`,
        [user.id],
      );

      if (cartRows.length === 0) throw new Error("Your cart is empty");
      if (cartRows.some((r) => !r.is_available)) {
        throw new Error("A product in your cart is currently unavailable");
      }

      const total = cartRows.reduce(
        (sum, item) => sum + Number(item.quantity) * Number(item.price),
        0,
      );
      const orderId = randomUUID();
      const now = new Date().toISOString();
      const paymentStatus = data.method === "COD" ? "PAYMENT_DUE" : "PENDING";
      const orderStatus = data.method === "COD" ? "Order Placed" : "Payment Pending";

      await tx.execute(
        `INSERT INTO orders (id, customer_id, request_key, total_amount, payment_method, payment_status, order_status, delivery_name, delivery_phone, hostel_name, room_number, delivery_instructions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          user.id,
          data.request,
          total,
          data.method,
          paymentStatus,
          orderStatus,
          data.delivery.name,
          data.delivery.phone,
          data.delivery.hostel,
          data.delivery.room,
          data.delivery.instructions,
          now,
          now,
        ],
      );

      for (const item of cartRows) {
        const qty = Number(item.quantity);
        const unitPrice = Number(item.price);
        await tx.execute(
          `INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, subtotal)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), orderId, item.product_id, item.name, qty, unitPrice, qty * unitPrice],
        );
      }

      await tx.execute(
        `INSERT INTO order_status_history (id, order_id, old_status, new_status, changed_by, created_at)
         VALUES (?, ?, NULL, ?, ?, ?)`,
        [randomUUID(), orderId, orderStatus, user.id, now],
      );

      await tx.execute(`DELETE FROM cart_items WHERE customer_id = ?`, [user.id]);

      return orderId;
    });
  });

const ORDER_NEXT_STATUS: Record<string, string> = {
  "Order Placed": "Accepted",
  "Payment Verified": "Accepted",
  Accepted: "Preparing",
  Preparing: "Ready",
  Ready: "Out for Delivery",
  "Out for Delivery": "Delivered",
};

export const adminAction = createServerFn({ method: "POST" })
  .inputValidator((v: { order: string; action: string }) =>
    z.object({ order: z.string().min(1), action: z.string().min(1) }).parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const admin = await requireAdminUser();
    const db = await getDb();
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      const order = await tx.queryOne<{
        id: string;
        total_amount: number | string;
        payment_method: string;
        payment_status: string;
        order_status: string;
      }>(`SELECT * FROM orders WHERE id = ?`, [data.order]);

      if (!order) throw new Error("Order not found");

      if (data.action === "cash") {
        if (order.payment_method !== "COD" || order.order_status !== "Delivered") {
          throw new Error("Record cash only after delivery");
        }
        if (order.payment_status === "PAID") return;
        await tx.execute(`UPDATE orders SET payment_status = 'PAID', updated_at = ? WHERE id = ?`, [
          now,
          order.id,
        ]);
        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, amount, currency, payment_status, verified_at, created_at)
           VALUES (?, ?, 'COD', ?, 'INR', 'PAID', ?, ?)`,
          [randomUUID(), order.id, Number(order.total_amount), now, now],
        );
        return;
      }

      if (order.order_status === "Delivered" || order.order_status === "Cancelled") {
        throw new Error("Order is already final");
      }
      if (
        order.payment_method === "ONLINE" &&
        order.payment_status !== "PAID" &&
        data.action !== "Cancelled"
      ) {
        throw new Error("Online payment has not been verified");
      }

      const expectedNext = ORDER_NEXT_STATUS[order.order_status];
      if (data.action !== "Cancelled" && data.action !== expectedNext) {
        throw new Error("Invalid order transition");
      }

      await tx.execute(`UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?`, [
        data.action,
        now,
        order.id,
      ]);
      await tx.execute(
        `INSERT INTO order_status_history (id, order_id, old_status, new_status, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [randomUUID(), order.id, order.order_status, data.action, admin.id, now],
      );
    });

    return true;
  });

export const adminCreateWalkInOrder = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      productId: string;
      quantity: number;
      name: string;
      phone: string;
      hostel: string;
      room: string;
      instructions?: string;
      paidCash?: boolean;
    }) =>
      z
        .object({
          productId: z.string().min(1),
          quantity: z.number().int().min(1).max(50),
          name: z.string().trim().min(2).max(100),
          phone: z.string().trim().min(4).max(20),
          hostel: z.string().trim().min(1).max(100),
          room: z.string().trim().min(1).max(30),
          instructions: z.string().max(500).optional(),
          paidCash: z.boolean().optional(),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const admin = await requireAdminUser();
    const db = await getDb();
    const now = new Date().toISOString();

    return db.transaction(async (tx) => {
      const product = await tx.queryOne<{
        id: string;
        name: string;
        price: number | string;
      }>(`SELECT id, name, price FROM products WHERE id = ?`, [data.productId]);
      if (!product) throw new Error("Product not found");

      const unitPrice = Number(product.price);
      const total = unitPrice * data.quantity;
      const orderId = randomUUID();
      const paid = Boolean(data.paidCash);
      const orderStatus = paid ? "Delivered" : "Order Placed";
      const paymentStatus = paid ? "PAID" : "PAYMENT_DUE";

      await tx.execute(
        `INSERT INTO orders (id, customer_id, request_key, total_amount, payment_method, payment_status, order_status, delivery_name, delivery_phone, hostel_name, room_number, delivery_instructions, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'COD', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          admin.id,
          randomUUID(),
          total,
          paymentStatus,
          orderStatus,
          data.name,
          data.phone,
          data.hostel,
          data.room,
          data.instructions ?? "Walk-in / counter order",
          now,
          now,
        ],
      );

      await tx.execute(
        `INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), orderId, product.id, product.name, data.quantity, unitPrice, total],
      );

      await tx.execute(
        `INSERT INTO order_status_history (id, order_id, old_status, new_status, changed_by, created_at)
         VALUES (?, ?, NULL, ?, ?, ?)`,
        [randomUUID(), orderId, orderStatus, admin.id, now],
      );

      if (paid) {
        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, amount, currency, payment_status, verified_at, created_at)
           VALUES (?, ?, 'COD', ?, 'INR', 'PAID', ?, ?)`,
          [randomUUID(), orderId, total, now, now],
        );
      }

      return orderId;
    });
  });

export const saveProduct = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      id?: string;
      name: string;
      price: number;
      description: string;
      category: string;
      is_available: boolean;
      image_url: string | null;
    }) =>
      z
        .object({
          id: z.string().optional(),
          name: z.string().trim().min(1).max(120),
          price: z.number().positive().max(100_000),
          description: z.string().trim().min(1).max(1000),
          category: z.string().trim().min(1).max(60),
          is_available: z.boolean(),
          image_url: z
            .string()
            .max(550_000)
            .nullable()
            .refine(
              (val) =>
                val === null ||
                val === "" ||
                val.startsWith("https://") ||
                /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
              "Invalid image format",
            ),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();
    const now = new Date().toISOString();
    const imageUrl = data.image_url ? data.image_url : null;
    const avail = data.is_available ? 1 : 0;

    if (data.id) {
      await db.execute(
        `UPDATE products SET name = ?, price = ?, description = ?, category = ?, is_available = ?, image_url = ?, updated_at = ? WHERE id = ?`,
        [data.name, data.price, data.description, data.category, avail, imageUrl, now, data.id],
      );
      return data.id;
    }

    const id = randomUUID();
    await db.execute(
      `INSERT INTO products (id, name, description, price, image_url, is_available, category, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, data.name, data.description, data.price, imageUrl, avail, data.category, now, now],
    );
    return id;
  });

export const saveBusinessSettings = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      business_name: string;
      contact_email: string;
      delivery_instructions: string;
      accepting_orders: boolean;
    }) =>
      z
        .object({
          business_name: z.string().trim().min(1).max(120),
          contact_email: z.string().trim().email().max(150),
          delivery_instructions: z.string().trim().min(1).max(500),
          accepting_orders: z.boolean(),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();
    const now = new Date().toISOString();

    await db.execute(
      `UPDATE business_settings SET business_name = ?, contact_email = ?, delivery_instructions = ?, accepting_orders = ?, updated_at = ? WHERE id = 1`,
      [
        data.business_name,
        data.contact_email,
        data.delivery_instructions,
        data.accepting_orders ? 1 : 0,
        now,
      ],
    );
    return true;
  });

export const report = createServerFn({ method: "GET" })
  .inputValidator((v: { from: string; to: string }) =>
    z.object({ from: z.iso.datetime(), to: z.iso.datetime() }).parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();

    const rows = await db.query<{
      total_amount: number | string;
      payment_method: string;
      payment_status: string;
      order_status: string;
      created_at: string;
    }>(
      `SELECT total_amount, payment_method, payment_status, order_status, created_at
       FROM orders WHERE created_at >= ? AND created_at < ?`,
      [data.from, data.to],
    );

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayIso = todayStart.toISOString();

    let today = 0;
    let pending = 0;
    let delivered = 0;
    let cancelled = 0;
    let revenue = 0;
    let due = 0;
    let pendingPayments = 0;
    let online = 0;
    let cod = 0;

    for (const o of rows) {
      const amt = Number(o.total_amount);
      if (o.created_at >= todayIso) today++;
      if (o.order_status !== "Delivered" && o.order_status !== "Cancelled") pending++;
      if (o.order_status === "Delivered") delivered++;
      if (o.order_status === "Cancelled") cancelled++;
      if (o.payment_status === "PAID") revenue += amt;
      if (
        o.payment_method === "COD" &&
        o.payment_status !== "PAID" &&
        o.order_status !== "Cancelled"
      ) {
        due += amt;
      }
      if (o.payment_status !== "PAID" && o.order_status !== "Cancelled") pendingPayments++;
      if (o.payment_method === "ONLINE") online++;
      if (o.payment_method === "COD") cod++;
    }

    return {
      total: rows.length,
      today,
      pending,
      delivered,
      cancelled,
      revenue,
      due,
      pending_payments: pendingPayments,
      online,
      cod,
    } as Record<string, number>;
  });

export const customers = createServerFn({ method: "GET" })
  .inputValidator((v: { page: number }) => z.object({ page: z.number().int().min(0) }).parse(v))
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();

    const [countRow, rows] = await Promise.all([
      db.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) AS cnt FROM users`),
      db.query<{
        id: string;
        full_name: string;
        email: string;
        phone: string;
        hostel_name: string;
        room_number: string;
        created_at: string;
      }>(
        `SELECT id, full_name, email, phone, hostel_name, room_number, created_at
         FROM users ORDER BY created_at DESC LIMIT 30 OFFSET ?`,
        [data.page * 30],
      ),
    ]);

    return { customers: rows, count: Number(countRow?.cnt ?? 0) };
  });

export const paymentRecords = createServerFn({ method: "GET" })
  .inputValidator((v: { page: number }) => z.object({ page: z.number().int().min(0) }).parse(v))
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();

    const [countRow, rows] = await Promise.all([
      db.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) AS cnt FROM payments`),
      db.query<{
        id: string;
        order_id: string;
        provider: string;
        provider_order_id: string | null;
        provider_payment_id: string | null;
        amount: number | string;
        currency: string;
        payment_status: string;
        verified_at: string | null;
        created_at: string;
        delivery_name: string | null;
      }>(
        `SELECT p.*, o.delivery_name
         FROM payments p
         LEFT JOIN orders o ON o.id = p.order_id
         ORDER BY p.created_at DESC
         LIMIT 30 OFFSET ?`,
        [data.page * 30],
      ),
    ]);

    return {
      records: rows.map((r) => ({
        ...r,
        amount: Number(r.amount),
        orders: r.delivery_name ? { delivery_name: r.delivery_name } : null,
      })),
      count: Number(countRow?.cnt ?? 0),
    };
  });

export const getAdminRecordsPage = createServerFn({ method: "GET" }).handler(async () => {
  const { requireAdminUser } = await import("./auth.server");
  const { getDb } = await import("./db.server");
  const admin = await requireAdminUser();
  const db = await getDb();

  const [userRows, roleRows, orderStatsRows, recordRows, recentOrders] = await Promise.all([
    db.query<{
      id: string;
      email: string;
      full_name: string;
      phone: string;
      hostel_name: string;
      room_number: string;
      password_updated_at: string;
      created_at: string;
    }>(
      `SELECT id, email, full_name, phone, hostel_name, room_number, password_updated_at, created_at
       FROM users ORDER BY created_at DESC LIMIT 200`,
    ),
    db.query<{ user_id: string; role: string }>(`SELECT user_id, role FROM user_roles`),
    db.query<{
      customer_id: string;
      orders_count: number | string;
      total_spent: number | string;
    }>(
      `SELECT customer_id, COUNT(*) AS orders_count, COALESCE(SUM(total_amount), 0) AS total_spent
       FROM orders GROUP BY customer_id`,
    ),
    db.query<{
      id: string;
      record_type: string;
      title: string;
      details: string;
      amount: number | string | null;
      related_user_id: string | null;
      created_by: string | null;
      created_at: string;
    }>(`SELECT * FROM business_records ORDER BY created_at DESC LIMIT 200`),
    db.query<{
      id: string;
      delivery_name: string;
      delivery_phone: string;
      hostel_name: string;
      room_number: string;
      total_amount: number | string;
      payment_method: string;
      payment_status: string;
      order_status: string;
      created_at: string;
    }>(
      `SELECT id, delivery_name, delivery_phone, hostel_name, room_number, total_amount, payment_method, payment_status, order_status, created_at
       FROM orders ORDER BY created_at DESC LIMIT 100`,
    ),
  ]);

  const adminIds = new Set(roleRows.filter((r) => r.role === "admin").map((r) => r.user_id));
  const statsByUser = new Map(
    orderStatsRows.map((s) => [
      s.customer_id,
      { ordersCount: Number(s.orders_count), totalSpent: Number(s.total_spent) },
    ]),
  );

  return {
    dbInfo: {
      backend: db.backend,
      locationLabel: db.locationLabel,
    },
    adminUser: {
      id: admin.id,
      email: admin.email,
      full_name: admin.full_name,
      password_updated_at: admin.password_updated_at,
    },
    accounts: userRows.map((u) => {
      const st = statsByUser.get(u.id);
      return {
        ...u,
        role: adminIds.has(u.id) ? ("admin" as const) : ("user" as const),
        ordersCount: st?.ordersCount ?? 0,
        totalSpent: st?.totalSpent ?? 0,
      };
    }),
    records: recordRows.map((r) => ({
      ...r,
      amount: r.amount === null || r.amount === undefined ? null : Number(r.amount),
    })),
    recentOrders: recentOrders.map((o) => ({
      ...o,
      total_amount: Number(o.total_amount),
    })),
  };
});

export const adminResetUserPassword = createServerFn({ method: "POST" })
  .inputValidator((v: { userId: string; newPassword: string }) =>
    z.object({ userId: z.string().min(1), newPassword: z.string().min(6).max(128) }).parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb, hashPassword } = await import("./db.server");
    const admin = await requireAdminUser();
    const db = await getDb();
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      const target = await tx.queryOne<{ id: string; email: string; full_name: string }>(
        `SELECT id, email, full_name FROM users WHERE id = ?`,
        [data.userId],
      );
      if (!target) throw new Error("Account not found");

      await tx.execute(
        `UPDATE users SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE id = ?`,
        [hashPassword(data.newPassword), now, now, target.id],
      );

      await tx.execute(
        `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
         VALUES (?, 'password_reset', ?, ?, NULL, ?, ?, ?)`,
        [
          randomUUID(),
          `Password reset for ${target.full_name || target.email}`,
          `Updated by admin (${admin.email}) for ${target.email}`,
          target.id,
          admin.id,
          now,
        ],
      );
    });

    return true;
  });

export const adminCreateCustomer = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      name: string;
      email: string;
      phone: string;
      hostel: string;
      room: string;
      password: string;
    }) =>
      z
        .object({
          name: z.string().trim().min(2).max(100),
          email: z.string().trim().email().max(150),
          phone: z.string().trim().min(4).max(20),
          hostel: z.string().trim().min(1).max(100),
          room: z.string().trim().min(1).max(30),
          password: z.string().min(6).max(128),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb, hashPassword } = await import("./db.server");
    const admin = await requireAdminUser();
    const db = await getDb();
    const email = data.email.toLowerCase();
    const now = new Date().toISOString();
    const userId = randomUUID();

    await db.transaction(async (tx) => {
      const existing = await tx.queryOne<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [
        email,
      ]);
      if (existing) throw new Error("An account with this email already exists");

      await tx.execute(
        `INSERT INTO users (id, email, password_hash, password_updated_at, full_name, phone, hostel_name, room_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          email,
          hashPassword(data.password),
          now,
          data.name,
          data.phone,
          data.hostel,
          data.room,
          now,
          now,
        ],
      );
      await tx.execute(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'user')`, [
        randomUUID(),
        userId,
      ]);
      await tx.execute(
        `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
         VALUES (?, 'customer_created', ?, ?, NULL, ?, ?, ?)`,
        [
          randomUUID(),
          `Added customer ${data.name}`,
          `${email} · ${data.hostel} Room ${data.room}`,
          userId,
          admin.id,
          now,
        ],
      );
    });

    return userId;
  });

export const adminAddBusinessRecord = createServerFn({ method: "POST" })
  .inputValidator(
    (v: {
      record_type: "note" | "expense" | "sale" | "stock" | "cash_register";
      title: string;
      details: string;
      amount: number | null;
    }) =>
      z
        .object({
          record_type: z.enum(["note", "expense", "sale", "stock", "cash_register"]),
          title: z.string().trim().min(1).max(160),
          details: z.string().trim().max(1000),
          amount: z.number().min(0).max(10_000_000).nullable(),
        })
        .parse(v),
  )
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const admin = await requireAdminUser();
    const db = await getDb();
    const id = randomUUID();
    const now = new Date().toISOString();

    await db.execute(
      `INSERT INTO business_records (id, record_type, title, details, amount, related_user_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
      [id, data.record_type, data.title, data.details, data.amount, admin.id, now],
    );
    return id;
  });

export const adminDeleteBusinessRecord = createServerFn({ method: "POST" })
  .inputValidator((v: { id: string }) => z.object({ id: z.string().min(1) }).parse(v))
  .handler(async ({ data }) => {
    const { requireAdminUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    await requireAdminUser();
    const db = await getDb();

    await db.execute(
      `DELETE FROM business_records
       WHERE id = ? AND record_type IN ('note', 'expense', 'sale', 'stock', 'cash_register')`,
      [data.id],
    );
    return true;
  });
