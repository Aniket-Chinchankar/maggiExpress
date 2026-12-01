import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth";
import { sessionOptions } from "@/features/data";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/reset-password")({
  head: () => pageHead("Reset Password"),
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionOptions),
  component: () => <AuthPage reset />,
});
