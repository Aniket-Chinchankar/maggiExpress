import { createFileRoute } from "@tanstack/react-router";
import { Checkout } from "@/features/customer";
import { catalogOptions, accountOptions } from "@/features/data";
import { pageHead } from "@/features/head";
import { paymentAvailability } from "@/features/payments.functions";
export const Route = createFileRoute("/_authenticated/checkout")({
  head: () => pageHead("Checkout"),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(catalogOptions),
      context.queryClient.ensureQueryData(accountOptions),
      context.queryClient.ensureQueryData({
        queryKey: ["payment-availability"],
        queryFn: () => paymentAvailability(),
      }),
    ]),
  component: () => <Checkout />,
});
