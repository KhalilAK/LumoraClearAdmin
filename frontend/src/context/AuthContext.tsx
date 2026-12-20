import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, SESSION_ENDED } from "../api/client";
import { invalidate } from "../api/cache";

interface AuthContextValue {
  authenticated: boolean | null; // null while the initial check is in flight
  role: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setAuthenticated(res.authenticated);
        setRole(res.role ?? null);
      })
      .catch(() => setAuthenticated(false));
  }, []);

  // Also drops loaded records, so the next person here can't go back to them.
  const signedOut = useCallback(() => {
    invalidate("");
    setAuthenticated(false);
    setRole(null);
  }, []);

  useEffect(() => {
    window.addEventListener(SESSION_ENDED, signedOut);
    return () => window.removeEventListener(SESSION_ENDED, signedOut);
  }, [signedOut]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setAuthenticated(true);
    setRole(res.role);
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    signedOut();
  }, [signedOut]);

  const value = useMemo(() => ({ authenticated, role, login, logout }), [authenticated, role, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
