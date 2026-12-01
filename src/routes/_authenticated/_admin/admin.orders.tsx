import { createFileRoute } from "@tanstack/react-router";
import { AdminOrders } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/orders")({
  head: () => pageHead("Admin Orders", "Secure Maggi Express orders management."),
  component: () => <AdminOrders />,
});
