import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth";
import { sessionOptions } from "@/features/data";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/admin/login")({
  head: () => pageHead("Admin Login"),
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionOptions),
  component: () => <AuthPage admin />,
});
