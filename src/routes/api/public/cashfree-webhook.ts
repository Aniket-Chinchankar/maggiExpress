import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
export const Route = createFileRoute("/api/public/cashfree-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret =
          process.env["CASHFREE_WEBHOOK_SECRET"] || process.env["CASHFREE_CLIENT_SECRET"];
        if (!secret) return new Response("Payments not configured", { status: 503 });
        const { validSignature, verifyCashfreeOrder } = await import("@/features/cashfree.server");
        const raw = await request.text();
        if (
          !validSignature(
            raw,
            request.headers.get("x-webhook-timestamp"),
            request.headers.get("x-webhook-signature"),
            secret,
          )
        )
          return new Response("Invalid signature", { status: 401 });
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw);
        } catch {
          return new Response("Invalid payload", { status: 400 });
        }
        const orderEvent = z
          .object({ data: z.object({ order: z.object({ order_id: z.uuid() }) }) })
          .safeParse(parsedJson);
        if (!orderEvent.success) {
          // Acknowledge Cashfree dashboard test pings and non-order events after signature check.
          return new Response("ok");
        }
        try {
          await verifyCashfreeOrder(orderEvent.data.data.order.order_id);
          return new Response("ok");
        } catch {
          return new Response("Unable to verify payment", { status: 400 });
        }
      },
    },
  },
});
