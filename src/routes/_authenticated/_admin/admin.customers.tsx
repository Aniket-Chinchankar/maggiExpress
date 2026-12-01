import { createFileRoute } from "@tanstack/react-router";
import { AdminCustomers } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/customers")({
  head: () => pageHead("Admin Customers", "Secure Maggi Express customers management."),
  component: () => <AdminCustomers />,
});
