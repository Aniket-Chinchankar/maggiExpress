import { createFileRoute } from "@tanstack/react-router";
import { Orders } from "@/features/customer";
import { ordersOptions } from "@/features/data";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => pageHead("Orders"),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(ordersOptions(0))]),
  component: () => <Orders />,
});
