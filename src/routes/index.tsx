import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/features/storefront";
import { catalogOptions } from "@/features/data";
import { pageHead } from "@/features/head";
export const Route = createFileRoute("/")({
  head: () => pageHead("Fresh Chicken Maggi, delivered to your room"),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogOptions),
  component: Storefront,
});
