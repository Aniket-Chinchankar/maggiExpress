import { createFileRoute } from "@tanstack/react-router";
import { AdminReports } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/dashboard")({
  head: () => pageHead("Admin Dashboard", "Secure Maggi Express dashboard management."),
  component: () => <AdminReports />,
});
