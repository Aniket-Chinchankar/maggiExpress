import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/register")({
  head: () => pageHead("Register"),
  component: () => <AuthPage register />,
});
