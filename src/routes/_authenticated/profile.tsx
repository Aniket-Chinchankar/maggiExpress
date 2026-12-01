import { createFileRoute } from "@tanstack/react-router";
import { Profile } from "@/features/customer";
import { accountOptions } from "@/features/data";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => pageHead("Profile"),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(accountOptions)]),
  component: () => <Profile />,
});
