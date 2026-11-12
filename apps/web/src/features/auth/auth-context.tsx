import type { LoginInput } from "@barberbot/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "@/api/client";
import { getToken, setToken } from "@/api/token";
import { AuthContext, type AuthState } from "./use-auth";

const meQueryKey = ["auth", "me"] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState(() => getToken() !== null);

  const me = useQuery({
    queryKey: meQueryKey,
    queryFn: api.auth.me,
    enabled: hasToken,
    retry: false,
    staleTime: Infinity,
  });

  const clearSession = useCallback(() => {
    setToken(null);
    setHasToken(false);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const login = useCallback(
    async (input: LoginInput) => {
      const { token, user } = await api.auth.login(input);
      setToken(token);
      queryClient.setQueryData(meQueryKey, user);
      setHasToken(true);
      return user;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Signing out locally is enough for the demo.
    }
    clearSession();
  }, [clearSession]);

  const state: AuthState = useMemo(() => {
    if (!hasToken) return { status: "anonymous", user: null };
    if (me.data) return { status: "authenticated", user: me.data };
    if (me.isError) return { status: "anonymous", user: null };
    return { status: "loading", user: null };
  }, [hasToken, me.data, me.isError]);

  const value = useMemo(() => ({ state, login, logout }), [state, login, logout]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
