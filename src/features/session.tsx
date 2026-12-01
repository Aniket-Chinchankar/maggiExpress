import { createContext, useContext, useCallback, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { sessionOptions } from "./data";
import type { AuthSessionUser } from "./auth.server";

interface SessionContextValue {
  user: AuthSessionUser | null;
  adminSetupRequired: boolean;
  ready: boolean;
  refreshSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue>({
  user: null,
  adminSetupRequired: false,
  ready: false,
  refreshSession: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const cache = useQueryClient();
  const { data, isPending } = useQuery(sessionOptions);

  const refreshSession = useCallback(async () => {
    await cache.invalidateQueries({ queryKey: ["session"] });
    await cache.invalidateQueries({ queryKey: ["account"] });
    await router.invalidate();
  }, [cache, router]);

  return (
    <SessionContext.Provider
      value={{
        user: data?.user ?? null,
        adminSetupRequired: data?.adminSetupRequired ?? false,
        ready: !isPending,
        refreshSession,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
