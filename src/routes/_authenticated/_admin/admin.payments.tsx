import { createFileRoute } from "@tanstack/react-router";
import { AdminReports } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/payments")({
  head: () => pageHead("Admin Payments", "Secure Maggi Express payments management."),
  component: () => <AdminReports payments />,
});
