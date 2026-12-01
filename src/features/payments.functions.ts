import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

export const paymentAvailability = createServerFn({ method: "GET" }).handler(() => ({
  available: Boolean(process.env["CASHFREE_CLIENT_ID"] && process.env["CASHFREE_CLIENT_SECRET"]),
  mode:
    process.env["CASHFREE_ENV"] === "production" ? ("production" as const) : ("sandbox" as const),
}));

export const startPayment = createServerFn({ method: "POST" })
  .inputValidator((v: { order: string }) => z.object({ order: z.uuid() }).parse(v))
  .handler(async ({ data }) => {
    const { requireAuthUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = await requireAuthUser();
    const db = await getDb();

    const order = await db.queryOne<{
      id: string;
      total_amount: number | string;
      payment_method: string;
      payment_status: string;
      order_status: string;
      delivery_phone: string;
      delivery_name: string;
    }>(
      `SELECT id, total_amount, payment_method, payment_status, order_status, delivery_phone, delivery_name
       FROM orders WHERE id = ? AND customer_id = ?`,
      [data.order, user.id],
    );
    if (!order || order.payment_method !== "ONLINE" || order.order_status === "Cancelled") {
      throw new Error("Payment order unavailable");
    }
    if (order.payment_status === "PAID") throw new Error("Already paid");

    const { CashfreeApiError, cashfreeRequest, verifyCashfreeOrder } = await import(
      "./cashfree.server"
    );
    const requestOrigin = new URL(getRequest().url).origin;
    const publicOrigin =
      process.env["PUBLIC_APP_URL"]?.trim().replace(/\/+$/, "") || requestOrigin;
    const totalAmount = Number(order.total_amount);
    const phoneDigits = order.delivery_phone.replace(/\D/g, "").slice(-10);
    if (phoneDigits.length < 10) {
      throw new Error("Please update your profile with a valid 10-digit phone number to pay online.");
    }
    const mode =
      process.env["CASHFREE_ENV"] === "production"
        ? ("production" as const)
        : ("sandbox" as const);

    let remote;
    try {
      remote = await cashfreeRequest("/orders/" + data.order);
    } catch (err) {
      if (!(err instanceof CashfreeApiError && err.status === 404)) {
        throw err;
      }
      const orderMeta: Record<string, string> = {
        return_url: requestOrigin + "/orders?payment_order=" + data.order,
      };
      if (publicOrigin.startsWith("https://")) {
        orderMeta["notify_url"] = publicOrigin + "/api/public/cashfree-webhook";
      }
      remote = await cashfreeRequest(
        "/orders",
        {
          order_id: data.order,
          order_amount: totalAmount,
          order_currency: "INR",
          customer_details: {
            customer_id: user.id,
            customer_phone: phoneDigits,
            customer_name: order.delivery_name,
          },
          order_meta: orderMeta,
        },
        data.order,
      );
    }
    if (
      remote.order_id !== data.order ||
      Number(remote.order_amount) !== totalAmount ||
      remote.order_currency !== "INR"
    ) {
      throw new Error("Payment mismatch");
    }
    if (remote.order_status === "PAID") {
      await verifyCashfreeOrder(data.order);
      return {
        paid: true as const,
        session: null,
        mode,
      };
    }
    if (remote.order_status === "EXPIRED" || remote.order_status === "TERMINATED") {
      throw new Error("This payment session has expired. Please place a new order.");
    }
    if (!remote.payment_session_id) {
      throw new Error("Unable to start payment session. Try again.");
    }
    return {
      paid: false as const,
      session: remote.payment_session_id as string,
      mode,
    };
  });

export const verifyPayment = createServerFn({ method: "POST" })
  .inputValidator((v: { order: string }) => z.object({ order: z.uuid() }).parse(v))
  .handler(async ({ data }) => {
    const { requireAuthUser } = await import("./auth.server");
    const { getDb } = await import("./db.server");
    const user = await requireAuthUser();
    const db = await getDb();

    const order = await db.queryOne<{ id: string }>(
      `SELECT id FROM orders WHERE id = ? AND customer_id = ?`,
      [data.order, user.id],
    );
    if (!order) throw new Error("Order not found");
    const { verifyCashfreeOrder } = await import("./cashfree.server");
    return verifyCashfreeOrder(data.order);
  });
