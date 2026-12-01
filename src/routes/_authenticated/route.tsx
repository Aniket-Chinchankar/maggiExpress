import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getSessionState } from "@/features/data";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async () => {
    const session = await getSessionState();
    if (!session.user) throw redirect({ to: "/auth" });
  },
  component: Outlet,
});
