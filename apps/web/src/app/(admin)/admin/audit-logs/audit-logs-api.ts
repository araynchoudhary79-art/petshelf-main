import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export interface AdminAuditLog {
  id: string;
  action: string;
  actorId: string | null;
  actorRole: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface AuditLogPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AuditLogFilters {
  actorId?: string | undefined;
  actorRole?: string | undefined;
  action?: string | undefined;
  entityType?: string | undefined;
  /** Bare `YYYY-MM-DD` date or full ISO-8601 `.datetime()` string. */
  from?: string | undefined;
  /** Bare `YYYY-MM-DD` date or full ISO-8601 `.datetime()` string. */
  to?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}

export interface AuditLogListResult {
  items: AdminAuditLog[];
  meta: AuditLogPaginationMeta;
}

export class AuditLogsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AuditLogsApiError";
    this.status = status;
    this.code = code;
  }
}

interface PaginatedEnvelope<T> {
  success?: boolean;
  data?: T[];
  meta?: AuditLogPaginationMeta;
  error?: {
    code?: string;
    message?: string;
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

/**
 * Normalizes a `YYYY-MM-DD` input or full ISO string into the strict ISO-8601
 * `.datetime()` format expected by `AdminAuditLogsQuerySchema`.
 */
export function normalizeAuditDateParam(
  raw: string | undefined,
  bound: "start" | "end",
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return bound === "start" ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function validateAuditDateRange(from?: string, to?: string): string | null {
  const isoFrom = normalizeAuditDateParam(from, "start");
  const isoTo = normalizeAuditDateParam(to, "end");
  if (from?.trim() && !isoFrom) return "Invalid start date.";
  if (to?.trim() && !isoTo) return "Invalid end date.";
  if (isoFrom && isoTo && new Date(isoFrom).getTime() > new Date(isoTo).getTime()) {
    return "'From' date must be on or before 'To' date.";
  }
  return null;
}

export function buildAuditLogsQueryString(filters: AuditLogFilters = {}): string {
  const params = new URLSearchParams();
  const actorId = filters.actorId?.trim();
  const actorRole = filters.actorRole?.trim();
  const action = filters.action?.trim();
  const entityType = filters.entityType?.trim();
  const from = normalizeAuditDateParam(filters.from, "start");
  const to = normalizeAuditDateParam(filters.to, "end");

  if (actorId && isValidUuid(actorId)) params.set("actorId", actorId);
  if (actorRole) params.set("actorRole", actorRole);
  if (action) params.set("action", action);
  if (entityType) params.set("entityType", entityType);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const page = filters.page && filters.page >= 1 ? Math.trunc(filters.page) : 1;
  const limit = filters.limit && filters.limit >= 1 ? Math.min(100, Math.trunc(filters.limit)) : 20;
  params.set("page", String(page));
  params.set("limit", String(limit));

  return `?${params.toString()}`;
}

/**
 * Formats redacted audit metadata safely as indented JSON text.
 * Guards against circular references without ever producing raw HTML.
 */
export function safeFormatMetadataJson(metadata: unknown): string {
  if (metadata === null || metadata === undefined) return "{}";
  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return "[Unserializable metadata]";
  }
}

export function getAuditActionBadgeClass(action: string): string {
  const upper = action.toUpperCase();
  if (
    upper.includes("REJECT") ||
    upper.includes("SUSPEND") ||
    upper.includes("DELETE") ||
    upper.includes("CANCEL")
  ) {
    return "bg-red-100 text-red-800";
  }
  if (upper.includes("APPROV") || upper.includes("CREAT") || upper.includes("ACTIVAT")) {
    return "bg-emerald-100 text-emerald-800";
  }
  if (upper.includes("REFUND") || upper.includes("MODERA") || upper.includes("LOCK")) {
    return "bg-amber-100 text-amber-800";
  }
  return "bg-neutral-100 text-neutral-800";
}

function buildErrorMessage(status: number, body: PaginatedEnvelope<unknown> | null): string {
  const apiMessage = body?.error?.message?.trim();
  if (apiMessage) return apiMessage;
  if (status === 401) return "Session expired. Please sign in as an admin to view audit logs.";
  if (status === 403) return "Access denied. Admin permissions are required for audit logs.";
  if (status === 502 || status === 503 || status === 504) {
    return `Audit log service is temporarily unavailable (HTTP ${status}). Please retry.`;
  }
  return `Failed to load audit logs (HTTP ${status}).`;
}

export async function fetchAdminAuditLogs(
  filters: AuditLogFilters = {},
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AuditLogListResult> {
  const rangeError = validateAuditDateRange(filters.from, filters.to);
  if (rangeError) {
    throw new AuditLogsApiError(400, "INVALID_DATE_RANGE", rangeError);
  }
  if (filters.actorId?.trim() && !isValidUuid(filters.actorId)) {
    throw new AuditLogsApiError(400, "INVALID_ACTOR_ID", "Actor ID must be a valid UUID.");
  }

  const base = resolveApiBaseUrl(apiBaseUrl);
  const qs = buildAuditLogsQueryString(filters);
  const response = await fetchFn(`${base}/admin/audit-logs${qs}`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  const payload = (await safeReadJson(response)) as PaginatedEnvelope<AdminAuditLog> | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    throw new AuditLogsApiError(response.status, code, buildErrorMessage(response.status, payload));
  }

  if (payload && payload.success === true && Array.isArray(payload.data)) {
    const fallbackMeta: AuditLogPaginationMeta = {
      page: filters.page ?? 1,
      limit: filters.limit ?? 20,
      total: payload.data.length,
      totalPages: payload.data.length === 0 ? 0 : 1,
    };
    return {
      items: payload.data,
      meta: payload.meta ?? fallbackMeta,
    };
  }

  throw new AuditLogsApiError(
    response.status,
    "INVALID_ENVELOPE",
    "Unexpected response format from audit logs API.",
  );
}
