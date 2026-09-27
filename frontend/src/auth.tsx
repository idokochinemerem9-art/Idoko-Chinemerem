import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { apiFetch, setAuthToken } from "@/src/api";
import { storage } from "@/src/utils/storage";

const TOKEN_KEY = "hello_token";

export type User = {
  id: string;
  username: string;
  name: string;
  bio: string;
  avatar_path: string | null;
  location?: string;
  website?: string;
  is_private?: boolean;
  language?: string;
  is_admin?: boolean;
  country: "India" | "Nigeria";
  currency: "INR" | "NGN";
  followers_count: number;
  following_count: number;
  posts_count: number;
  is_premium: boolean;
  wallet_balance: number;
  monetization_eligible: boolean;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; password: string; username: string; name: string; country: "India" | "Nigeria" }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (u: User) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const token = await storage.secureGet<string>(TOKEN_KEY, "");
      if (token) {
        setAuthToken(token);
        try {
          const res = await apiFetch<{ user: User }>("/auth/me");
          setUserState(res.user);
        } catch {
          setAuthToken(null);
          await storage.secureRemove(TOKEN_KEY);
        }
      }
      setLoading(false);
    })();
  }, []);

  const persist = useCallback(async (token: string, u: User) => {
    setAuthToken(token);
    await storage.secureSet(TOKEN_KEY, token);
    setUserState(u);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await persist(res.token, res.user);
  }, [persist]);

  const register = useCallback(async (data: { email: string; password: string; username: string; name: string; country: "India" | "Nigeria" }) => {
    const res = await apiFetch<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
    await persist(res.token, res.user);
  }, [persist]);

  const logout = useCallback(async () => {
    setAuthToken(null);
    await storage.secureRemove(TOKEN_KEY);
    setUserState(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: User }>("/auth/me");
      setUserState(res.user);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser, setUser: setUserState }),
    [user, loading, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
