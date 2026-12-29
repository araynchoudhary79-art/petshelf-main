import { formatPaise } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../lib/api-client";

export interface AdminOverview {
  totalUsers: number;
  activeSellers: number;
  pendingKycSellers: number;
  pendingModerationProducts: number;
  totalOrders: number;
  pendingReturns: number;
  totalGmvPaise: string;
}

export interface AdminCitySales {
  cityId: string;
  cityName: string;
  orderCount: number;
  gmvPaise: string;
}

export interface AdminTopCategory {
  categoryId: string;
  categoryName: string;
  itemCount: number;
  gmvPaise: string;
}

export interface AdminPendingApprovals {
  sellersKyc: number;
  productsModeration: number;
  total: number;
}

export interface AdminAnalytics {
  gmvPaise: string;
  commissionPaise: string;
  totalOrders: number;
  activeSellers: number;
  ordersByStatus: Record<string, number>;
  pendingApprovals: AdminPendingApprovals;
  citySales: AdminCitySales[];
  topCategories: AdminTopCategory[];
  returnRateBps: number;
}

export interface AdminAnalyticsFilters {
  from?: string | undefined;
  to?: string | undefined;
  cityId?: string | undefined;
}

export interface AdminAnalyticsBreakdown {
  dailyGmv?: Array<{ date: string; orderCount: number; gmvPaise: string }>;
  paymentMethods?: Record<string, number>;
  [key: string]: unknown;
}

export interface AdminDashboardData {
  overview: AdminOverview;
  analytics: AdminAnalytics;
  breakdown: AdminAnalyticsBreakdown | null;
}

export class AnalyticsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AnalyticsApiError";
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

/**
 * Safely parses an integer paise string/number/bigint without floating-point drift.
 * Returns `0n` for missing or non-integer inputs.
 */
export function parsePaiseBigInt(value: string | number | bigint | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === "bigint") return value < 0n ? 0n : value;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return 0n;
    return BigInt(Math.trunc(value));
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 0n;
  return BigInt(trimmed);
}

/**
 * Formats an integer paise value strictly via `formatPaise` from `@petshelf/shared-types`.
 */
export function formatPaiseString(
  value: string | number | bigint | null | undefined,
  showDecimals = false,
): string {
  return formatPaise(parsePaiseBigInt(value), { showDecimals });
}

/**
 * Computes basis points (`0`–`10000`) using pure BigInt integer math.
 * Returns `0` when `totalPaise` is zero or negative to avoid divide-by-zero errors.
 */
export function computeShareBps(
  partPaise: string | number | bigint,
  totalPaise: string | number | bigint,
): number {
  const part = parsePaiseBigInt(partPaise);
  const total = parsePaiseBigInt(totalPaise);
  if (total <= 0n || part <= 0n) return 0;
  const bps = (part * 10000n) / total;
  return bps > 10000n ? 10000 : Number(bps);
}

/**
 * Formats integer basis points (e.g. `250` -> `"2.50%"`) without float rounding drift.
 */
export function formatBpsPercent(bps: number): string {
  const clamped = Number.isFinite(bps) && bps > 0 ? Math.min(10000, Math.trunc(bps)) : 0;
  const whole = Math.trunc(clamped / 100);
  const frac = String(clamped % 100).padStart(2, "0");
  return `${whole}.${frac}%`;
}

/**
 * Builds a normalized query string for optional analytics filters.
 */
export function buildAnalyticsQueryString(filters?: AdminAnalyticsFilters): string {
  if (!filters) return "";
  const params = new URLSearchParams();
  const from = filters.from?.trim();
  const to = filters.to?.trim();
  const cityId = filters.cityId?.trim();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (cityId) params.set("cityId", cityId);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function buildErrorMessage(status: number, body: EnvelopeResponse<unknown> | null): string {
  const apiMessage = body?.error?.message?.trim();
  if (apiMessage) return apiMessage;
  if (status === 401) return "Session expired. Please sign in as an admin to view analytics.";
  if (status === 403) return "Access denied. Admin permissions are required for this dashboard.";
  if (status === 502 || status === 503 || status === 504) {
    return `Analytics service is temporarily unavailable (HTTP ${status}). Please retry.`;
  }
  return `Failed to load analytics (HTTP ${status}).`;
}

async function getEnvelope<T>(
  path: string,
  fetchFn: typeof fetch,
  apiBaseUrl?: string | undefined,
): Promise<T> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const response = await fetchFn(`${base}${path}`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  const payload = (await safeReadJson(response)) as EnvelopeResponse<T> | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    throw new AnalyticsApiError(response.status, code, buildErrorMessage(response.status, payload));
  }

  if (payload && payload.success === true && payload.data !== undefined) {
    return payload.data;
  }

  throw new AnalyticsApiError(
    response.status,
    "INVALID_ENVELOPE",
    "Unexpected response format from analytics API.",
  );
}

export function fetchAdminOverview(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminOverview> {
  return getEnvelope<AdminOverview>("/admin/overview", fetchFn, apiBaseUrl);
}

export function fetchAdminAnalytics(
  filters?: AdminAnalyticsFilters,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminAnalytics> {
  const qs = buildAnalyticsQueryString(filters);
  return getEnvelope<AdminAnalytics>(`/admin/analytics${qs}`, fetchFn, apiBaseUrl);
}

/**
 * Fetches optional extended breakdown data if mounted on the backend.
 * Gracefully returns `null` when the endpoint returns `404`.
 */
export async function fetchAdminAnalyticsBreakdown(
  filters?: AdminAnalyticsFilters,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminAnalyticsBreakdown | null> {
  const qs = buildAnalyticsQueryString(filters);
  try {
    return await getEnvelope<AdminAnalyticsBreakdown>(
      `/admin/analytics/breakdown${qs}`,
      fetchFn,
      apiBaseUrl,
    );
  } catch (err) {
    if (err instanceof AnalyticsApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function fetchAdminDashboardData(
  filters?: AdminAnalyticsFilters,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminDashboardData> {
  const [overview, analytics, breakdown] = await Promise.all([
    fetchAdminOverview(fetchFn, apiBaseUrl),
    fetchAdminAnalytics(filters, fetchFn, apiBaseUrl),
    fetchAdminAnalyticsBreakdown(filters, fetchFn, apiBaseUrl),
  ]);

  return { overview, analytics, breakdown };
}
