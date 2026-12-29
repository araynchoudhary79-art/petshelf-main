"use client";

import { useCallback, useEffect, useState } from "react";
import { CSRF_HEADER, CSRF_HEADER_VALUE, resolveApiBaseUrl, safeReadJson } from "./api-client";
import { type AuthSession } from "./role-guard";

export type AuthSessionStatus = "loading" | "authenticated" | "unauthenticated" | "error";

export interface AuthSessionState {
  status: AuthSessionStatus;
  session: AuthSession | null;
  error?: string | undefined;
}

const API_BASE = resolveApiBaseUrl();

function unwrapSession(raw: unknown): AuthSession | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const payload =
    "data" in raw && (raw as { data?: unknown }).data !== undefined
      ? (raw as { data: unknown }).data
      : raw;

  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as Partial<AuthSession> & { id?: string };
  const userId = candidate.userId ?? candidate.id;
  if (!userId || !candidate.role) {
    return null;
  }

  return {
    userId,
    role: candidate.role,
    ...(candidate.email !== undefined ? { email: candidate.email } : {}),
  };
}

export async function fetchCurrentSession(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AuthSession | null> {
  const res = await fetchFn(`${apiBaseUrl.replace(/\/+$/, "")}/auth/me`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Failed to verify session (HTTP ${res.status}).`);
  }

  return unwrapSession(await safeReadJson(res));
}

export async function logoutSession(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<void> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: {
      [CSRF_HEADER]: CSRF_HEADER_VALUE,
    },
  });

  if (!res.ok && res.status !== 401) {
    throw new Error(`Failed to sign out (HTTP ${res.status}).`);
  }
}

export function useAuthSession(enabled = true) {
  const [state, setState] = useState<AuthSessionState>({
    status: enabled ? "loading" : "unauthenticated",
    session: null,
  });

  const reload = useCallback(async () => {
    setState({ status: "loading", session: null });
    try {
      const session = await fetchCurrentSession();
      if (!session) {
        setState({ status: "unauthenticated", session: null });
        return;
      }
      setState({ status: "authenticated", session });
    } catch (err) {
      setState({
        status: "error",
        session: null,
        error: err instanceof Error ? err.message : "Could not load session.",
      });
    }
  }, []);

  const signOut = useCallback(async () => {
    await logoutSession();
    setState({ status: "unauthenticated", session: null });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void reload();
  }, [enabled, reload]);

  return {
    ...state,
    reload,
    signOut,
  };
}
