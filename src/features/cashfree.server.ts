import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { matchesPayment } from "./rules";

export class CashfreeApiError extends Error {
  status: number;
  code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CashfreeApiError";
    this.status = status;
    this.code = code;
  }
}

export function validSignature(
  raw: string,
  timestamp: string | null,
  signature: string | null,
  secret: string,
) {
  if (!timestamp || !signature) return false;
  const expected = Buffer.from(
    createHmac("sha256", secret)
      .update(timestamp + raw)
      .digest("base64"),
  );
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function cashfreeRequest(path: string, body?: unknown, idempotency?: string) {
  const id = process.env["CASHFREE_CLIENT_ID"];
  const secret = process.env["CASHFREE_CLIENT_SECRET"];
  if (!id || !secret) throw new Error("Cashfree payments are awaiting credentials");
  const base =
    process.env["CASHFREE_ENV"] === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-api-version": "2025-01-01",
    "x-client-id": id,
    "x-client-secret": secret,
  };
  if (idempotency) headers["x-idempotency-key"] = idempotency;
  const result = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!result.ok) {
    let providerMessage = "";
    let providerCode: string | undefined;
    try {
      const text = await result.text();
      const parsed = JSON.parse(text) as { message?: string; code?: string };
      providerMessage = parsed.message || text;
      providerCode = parsed.code;
    } catch {
      // ignore unparseable error response
    }
    console.error(`[Cashfree] ${body ? "POST" : "GET"} ${path} failed (${result.status}): ${providerMessage}`);
    throw new CashfreeApiError(
      providerMessage || "Cashfree could not process this payment. Try again later.",
      result.status,
      providerCode,
    );
  }
  return result.json();
}

export async function verifyCashfreeOrder(id: string) {
  const { getDb } = await import("./db.server");
  const db = await getDb();
  const orderRow = await db.queryOne<{
    id: string;
    total_amount: number | string;
    payment_method: string;
    payment_status: string;
    order_status: string;
  }>(
    `SELECT id, total_amount, payment_method, payment_status, order_status FROM orders WHERE id = ?`,
    [id],
  );
  if (!orderRow) throw new Error("Order not found");
  const order = {
    id: orderRow.id,
    total_amount: Number(orderRow.total_amount),
    payment_method: orderRow.payment_method,
  };

  const remote = await cashfreeRequest("/orders/" + id);
  if (
    remote.order_id !== id ||
    Number(remote.order_amount) !== order.total_amount ||
    remote.order_currency !== "INR"
  ) {
    throw new Error("Payment order mismatch");
  }

  const payments = (await cashfreeRequest("/orders/" + id + "/payments")) as {
    cf_payment_id: string | number;
    payment_amount: number;
    payment_currency: string;
    payment_status: string;
  }[];

  const successful = payments.find((p) =>
    matchesPayment(order, { ...p, order_id: remote.order_id }),
  );

  if (!successful) {
    const failed = payments.find(
      (p) =>
        p.payment_status === "FAILED" &&
        Number(p.payment_amount) === order.total_amount &&
        p.payment_currency === "INR",
    );
    if (failed && !payments.some((p) => p.payment_status === "PENDING")) {
      const now = new Date().toISOString();
      const lockSuffix = db.backend === "postgres" ? " FOR UPDATE" : "";
      await db.transaction(async (tx) => {
        const current = await tx.queryOne<{ payment_status: string }>(
          `SELECT payment_status FROM orders WHERE id = ?${lockSuffix}`,
          [id],
        );
        if (!current || current.payment_status === "PAID") return;
        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, provider_order_id, provider_payment_id, amount, currency, payment_status, created_at)
           VALUES (?, ?, 'Cashfree', ?, ?, ?, 'INR', 'FAILED', ?)
           ON CONFLICT (provider_payment_id) DO NOTHING`,
          [randomUUID(), id, id, String(failed.cf_payment_id), Number(failed.payment_amount), now],
        );
        await tx.execute(
          `UPDATE orders SET payment_status = 'FAILED', updated_at = ? WHERE id = ? AND payment_status <> 'PAID'`,
          [now, id],
        );
      });
      return { paid: false, failed: true };
    }
    return { paid: false, failed: false };
  }

  const now = new Date().toISOString();
  const lockSuffix = db.backend === "postgres" ? " FOR UPDATE" : "";
  await db.transaction(async (tx) => {
    const current = await tx.queryOne<{
      payment_status: string;
      order_status: string;
      payment_method: string;
      total_amount: number | string;
    }>(
      `SELECT payment_status, order_status, payment_method, total_amount FROM orders WHERE id = ?${lockSuffix}`,
      [id],
    );
    if (
      !current ||
      current.payment_method !== "ONLINE" ||
      Number(current.total_amount) !== Number(successful.payment_amount) ||
      successful.payment_currency !== "INR"
    ) {
      throw new Error("Payment does not match order");
    }
    if (current.payment_status === "PAID") return;

    await tx.execute(
      `INSERT INTO payments (id, order_id, provider, provider_order_id, provider_payment_id, amount, currency, payment_status, verified_at, created_at)
       VALUES (?, ?, 'Cashfree', ?, ?, ?, ?, 'PAID', ?, ?)
       ON CONFLICT (provider_payment_id) DO NOTHING`,
      [
        randomUUID(),
        id,
        id,
        String(successful.cf_payment_id),
        Number(successful.payment_amount),
        successful.payment_currency,
        now,
        now,
      ],
    );

    const nextStatus = current.order_status === "Cancelled" ? "Cancelled" : "Payment Verified";
    await tx.execute(
      `UPDATE orders SET payment_status = 'PAID', order_status = ?, updated_at = ? WHERE id = ? AND payment_status <> 'PAID'`,
      [nextStatus, now, id],
    );
    await tx.execute(
      `INSERT INTO order_status_history (id, order_id, old_status, new_status, changed_by, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
      [randomUUID(), id, current.order_status, nextStatus, now],
    );
  });

  return { paid: true };
}
