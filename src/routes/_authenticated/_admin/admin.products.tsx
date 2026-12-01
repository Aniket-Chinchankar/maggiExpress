import { createFileRoute } from "@tanstack/react-router";
import { AdminProducts } from "@/features/admin";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/_authenticated/_admin/admin/products")({
  head: () => pageHead("Admin Products", "Secure Maggi Express products management."),
  component: () => <AdminProducts />,
});
