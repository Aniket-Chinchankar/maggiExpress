import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/features/storefront";
import { catalogOptions, accountOptions } from "@/features/data";
import { pageHead } from "@/features/head";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => pageHead("Home"),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(catalogOptions),
      context.queryClient.ensureQueryData(accountOptions),
    ]),
  component: () => <Storefront />,
});
