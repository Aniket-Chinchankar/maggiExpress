import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/login")({
  head: () => pageHead("Login"),
  component: () => <AuthPage />,
});
