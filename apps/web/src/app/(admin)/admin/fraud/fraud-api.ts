import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export type FraudSeverity = "LOW" | "MEDIUM" | "HIGH";

export interface AdminFraudAlert {
  id: string;
  severity: FraudSeverity;
  ruleCode: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AdminFraudAlertDetail {
  id?: string;
  evidence?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FraudAlertFilters {
  severity: "ALL" | FraudSeverity;
  ruleCode: string;
  search: string;
}

export interface PaginatedFraudAlerts {
  items: AdminFraudAlert[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export class FraudAlertsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "FraudAlertsApiError";
    this.status = status;
    this.code = code;
  }
}

interface EnvelopeResponse<T> {
  success?: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

export function getFraudSeverityBadgeClass(severity: FraudSeverity): string {
  switch (severity) {
    case "HIGH":
      return "bg-red-100 text-red-800 border-red-200";
    case "MEDIUM":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "LOW":
      return "bg-sky-100 text-sky-800 border-sky-200";
  }
}

export function formatFraudRuleLabel(ruleCode: string): string {
  return ruleCode.replace(/_/g, " ");
}

/**
 * Resolves a safe internal Admin Console route for linked fraud alert entities.
 * Returns `null` when no dedicated console route exists (e.g., `WEBHOOK_EVENT`).
 */
export function resolveFraudEntityHref(entityType: string, entityId: string): string | null {
  const normalized = entityType.trim().toUpperCase();
  if (!entityId.trim()) return null;
  if (normalized === "ORDER") return `/admin/orders/${encodeURIComponent(entityId)}`;
  if (normalized === "SELLER") return `/admin/sellers`;
  if (normalized === "USER") return `/admin/users`;
  return null;
}

export function filterAndPaginateFraudAlerts(
  alerts: readonly AdminFraudAlert[],
  filters: FraudAlertFilters,
  page: number,
  limit = 15,
): PaginatedFraudAlerts {
  const q = filters.search.trim().toLowerCase();
  const rule = filters.ruleCode.trim().toUpperCase();

  const filtered = alerts.filter((alert) => {
    if (filters.severity !== "ALL" && alert.severity !== filters.severity) {
      return false;
    }
    if (rule && alert.ruleCode.toUpperCase() !== rule) {
      return false;
    }
    if (q) {
      const hay =
        `${alert.ruleCode} ${alert.entityType} ${alert.entityId} ${alert.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const safeLimit = Math.max(1, Math.trunc(limit));
  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safeLimit);
  const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, Math.trunc(page)), totalPages);
  const start = (safePage - 1) * safeLimit;

  return {
    items: filtered.slice(start, start + safeLimit),
    page: safePage,
    limit: safeLimit,
    total,
    totalPages,
  };
}

function buildErrorMessage(status: number, body: EnvelopeResponse<unknown> | null): string {
  const apiMessage = body?.error?.message?.trim();
  if (apiMessage) return apiMessage;
  if (status === 401) return "Session expired. Please sign in as an admin to view fraud alerts.";
  if (status === 403) return "Access denied. Admin permissions are required for fraud alerts.";
  if (status === 502 || status === 503 || status === 504) {
    return `Fraud alert service is temporarily unavailable (HTTP ${status}). Please retry.`;
  }
  return `Failed to load fraud alerts (HTTP ${status}).`;
}

export async function fetchAdminFraudAlerts(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminFraudAlert[]> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const response = await fetchFn(`${base}/admin/fraud-alerts`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  const payload = (await safeReadJson(response)) as EnvelopeResponse<AdminFraudAlert[]> | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    throw new FraudAlertsApiError(
      response.status,
      code,
      buildErrorMessage(response.status, payload),
    );
  }

  if (payload && payload.success === true && Array.isArray(payload.data)) {
    return payload.data;
  }

  throw new FraudAlertsApiError(
    response.status,
    "INVALID_ENVELOPE",
    "Unexpected response format from fraud alerts API.",
  );
}

/**
 * Fetches optional extended fraud alert evidence if mounted on the backend.
 * Gracefully returns `null` when the endpoint returns `404`.
 */
export async function fetchAdminFraudAlertsDetailed(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminFraudAlertDetail[] | null> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const response = await fetchFn(`${base}/admin/fraud-alerts/detailed`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  if (response.status === 404) {
    return null;
  }

  const payload = (await safeReadJson(response)) as EnvelopeResponse<
    AdminFraudAlertDetail[]
  > | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    throw new FraudAlertsApiError(
      response.status,
      code,
      buildErrorMessage(response.status, payload),
    );
  }

  if (payload && payload.success === true && Array.isArray(payload.data)) {
    return payload.data;
  }

  return null;
}
