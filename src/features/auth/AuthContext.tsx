import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ApiError,
  apiRequest,
  clearAuthSession,
  getStoredToken,
  getStoredUserJson,
  saveAuthSession,
  setUnauthorizedHandler,
} from "../../lib/api";
import type { LoginResponse, User } from "../../lib/types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isRestoring: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialUser(): User | null {
  const raw = getStoredUserJson();
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<User | null>(() => readInitialUser());
  const [isRestoring, setIsRestoring] = useState<boolean>(() => Boolean(getStoredToken()));
  const skipNextVerifyRef = useRef(false);

  const forceClearSession = useCallback(() => {
    clearAuthSession();
    setToken(null);
    setUser(null);
    setIsRestoring(false);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(forceClearSession);
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [forceClearSession]);

  useEffect(() => {
    if (!token) {
      setIsRestoring(false);
      return;
    }
    if (skipNextVerifyRef.current) {
      skipNextVerifyRef.current = false;
      setIsRestoring(false);
      return;
    }
    let cancelled = false;
    apiRequest<User>("/api/auth/me/")
      .then((freshUser) => {
        if (cancelled) {
          return;
        }
        saveAuthSession(token, JSON.stringify(freshUser));
        setUser(freshUser);
        setIsRestoring(false);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        if (err instanceof ApiError && err.status === 401) {
          forceClearSession();
        } else {
          setIsRestoring(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, forceClearSession]);

  const login = useCallback(
    async (username: string, password: string): Promise<User> => {
      const response = await apiRequest<LoginResponse>(
        "/api/auth/login/",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
        },
        { skipAuthRedirect: true },
      );
      saveAuthSession(response.token, JSON.stringify(response.user));
      skipNextVerifyRef.current = true;
      setToken(response.token);
      setUser(response.user);
      setIsRestoring(false);
      queryClient.clear();
      return response.user;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await apiRequest<{ detail: string }>(
          "/api/auth/logout/",
          { method: "POST" },
          { skipAuthRedirect: true },
        );
      }
    } catch {
      // Client still discards session if server is unreachable or token expired
    } finally {
      forceClearSession();
    }
  }, [forceClearSession]);

  const value = useMemo(
    () => ({
      user,
      token,
      isRestoring,
      login,
      logout,
    }),
    [user, token, isRestoring, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
