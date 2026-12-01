"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiRequest, resetApiSession, updateCsrfToken } from "@/lib/api-client";

export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: "customer" | "shipper" | "staff" | "admin";
  membershipTier: string;
  emailVerified: boolean;
};

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  setUser: (user: AuthUser | null) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const result = await apiRequest<{ user: AuthUser }>("/users/me");
      setUser(result.user);
      return result.user;
    } catch (error) {
      setUser(null);
      if (error instanceof Error && error.message.startsWith("Không kết nối")) throw error;
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hasSession = document.cookie.split("; ").some((cookie) => cookie === "mk_session=1");
    if (!hasSession) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    void refreshUser().catch(() => undefined).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const login = useCallback(async (identifier: string, password: string, rememberMe: boolean) => {
    const result = await apiRequest<{ user: AuthUser; csrfToken: string }>("/auth/login", {
      method: "POST",
      body: { identifier, password, rememberMe },
    });
    updateCsrfToken(result.csrfToken);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/auth/logout", { method: "POST", retryAuth: false });
    } finally {
      setUser(null);
      resetApiSession();
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, refreshUser, setUser }),
    [user, loading, login, logout, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
