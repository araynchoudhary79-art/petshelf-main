"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthUserDto, LoginInput, RegisterInput, UserRole } from "@petshelf/shared-types";
import { getMeRequest, loginRequest, logoutRequest, registerRequest } from "@/lib/auth";
import { addressKeys, cartKeys, orderKeys, wishlistKeys } from "@/lib/query-keys";

export interface AuthContextValue {
  user: AuthUserDto | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<AuthUserDto>;
  register: (input: RegisterInput) => Promise<AuthUserDto>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUserDto | null>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = React.useState<AuthUserDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  const refreshSession = React.useCallback(async (): Promise<AuthUserDto | null> => {
    try {
      const me = await getMeRequest();
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    void refreshSession().finally(() => {
      if (active) setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshSession]);

  const login = React.useCallback(async (input: LoginInput): Promise<AuthUserDto> => {
    const session = await loginRequest(input);
    setUser(session.user);
    return session.user;
  }, []);

  const register = React.useCallback(async (input: RegisterInput): Promise<AuthUserDto> => {
    const session = await registerRequest(input);
    setUser(session.user);
    return session.user;
  }, []);

  const logout = React.useCallback(async (): Promise<void> => {
    await logoutRequest();
    setUser(null);
    queryClient.removeQueries({ queryKey: addressKeys.all });
    queryClient.removeQueries({ queryKey: wishlistKeys.all });
    queryClient.removeQueries({ queryKey: cartKeys.all });
    queryClient.removeQueries({ queryKey: orderKeys.all });
  }, [queryClient]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      logout,
      refreshSession,
    }),
    [user, isLoading, login, register, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
