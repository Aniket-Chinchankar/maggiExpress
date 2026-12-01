import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getSessionState } from "@/features/data";

export const Route = createFileRoute("/_authenticated/_admin")({
  beforeLoad: async () => {
    const session = await getSessionState();
    if (!session.user?.isAdmin) throw redirect({ to: "/admin/login" });
  },
  component: Outlet,
});
