import { createFileRoute } from "@tanstack/react-router";
import { AdminSettings } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/settings")({
  head: () => pageHead("Admin Settings", "Secure Maggi Express settings management."),
  component: () => <AdminSettings />,
});
