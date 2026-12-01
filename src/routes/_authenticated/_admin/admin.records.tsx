import { createFileRoute } from "@tanstack/react-router";
import { AdminRecords } from "@/features/admin";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/_authenticated/_admin/admin/records")({
  head: () =>
    pageHead(
      "Admin Records & Passwords",
      "Manage admin password, customer passwords and daily business records.",
    ),
  component: () => <AdminRecords />,
});
