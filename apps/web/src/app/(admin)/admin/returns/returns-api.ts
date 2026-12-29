import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";
import { type AdminReturnDecisionStatus, type ReturnFilterTab } from "./returns-validation";

export interface ReturnLineItem {
  id: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  lineTotalPaise: string;
  isConsumable: boolean;
}

export interface AdminReturnItem {
  id: string;
  subOrderId: string;
  subOrderNumber: string;
  orderNumber: string;
  customerName: string;
  sellerName: string;
  status: string;
  reason: string;
  refundAmountPaise: string;
  photoUrls: string[];
  isConsumable: boolean;
  items: ReturnLineItem[];
  resolutionNotes?: string | null | undefined;
  createdAt: string;
}

export interface AdminReturnsMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminReturnsListResult {
  items: AdminReturnItem[];
  meta: AdminReturnsMeta;
  endpointUnavailable: boolean;
}

export interface AdminReturnDecisionPayload {
  status: AdminReturnDecisionStatus;
  notes: string;
  restoreStock?: boolean | undefined;
}

export class AdminReturnsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "ADMIN_RETURNS_ERROR") {
    super(message);
    this.name = "AdminReturnsApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

export function buildReturnsQueryString(params: {
  status?: ReturnFilterTab | undefined;
  q?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  const q = params.q?.trim();
  if (q) {
    query.set("q", q);
  }
  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.min(50, Math.max(1, params.limit ?? 20))));
  return query.toString();
}

export function unwrapReturnsEnvelope(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): { items: AdminReturnItem[]; meta: AdminReturnsMeta } {
  if (Array.isArray(raw)) {
    return {
      items: raw as AdminReturnItem[],
      meta: {
        page: fallbackPage,
        limit: fallbackLimit,
        total: raw.length,
        totalPages: Math.max(1, Math.ceil(raw.length / fallbackLimit)),
      },
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as { data?: unknown; meta?: Partial<AdminReturnsMeta> };
    const items = Array.isArray(obj.data) ? (obj.data as AdminReturnItem[]) : [];
    const total = obj.meta?.total ?? items.length;
    const limit = obj.meta?.limit ?? fallbackLimit;
    const page = obj.meta?.page ?? fallbackPage;
    const totalPages = obj.meta?.totalPages ?? Math.max(1, Math.ceil(total / limit));
    return { items, meta: { page, limit, total, totalPages } };
  }
  return {
    items: [],
    meta: { page: fallbackPage, limit: fallbackLimit, total: 0, totalPages: 1 },
  };
}

function buildError(status: number, body: unknown, fallback: string): AdminReturnsApiError {
  const errObj =
    body && typeof body === "object"
      ? (body as { error?: { code?: string; message?: string }; message?: string })
      : null;
  if (status === 401) {
    return new AdminReturnsApiError(
      "Your admin session has expired. Please sign in again.",
      401,
      errObj?.error?.code ?? "UNAUTHORIZED",
    );
  }
  if (status === 403) {
    return new AdminReturnsApiError(
      "You do not have ADMIN permissions to manage returns.",
      403,
      errObj?.error?.code ?? "FORBIDDEN",
    );
  }
  if (status === 404) {
    return new AdminReturnsApiError(
      errObj?.error?.message ?? "Return request not found.",
      404,
      errObj?.error?.code ?? "NOT_FOUND",
    );
  }
  if (status === 409) {
    return new AdminReturnsApiError(
      errObj?.error?.message ?? "Return request is already resolved or locked.",
      409,
      errObj?.error?.code ?? "CONFLICT",
    );
  }
  const msg = errObj?.error?.message ?? errObj?.message ?? `${fallback} (HTTP ${status}).`;
  return new AdminReturnsApiError(msg, status, errObj?.error?.code ?? `HTTP_${status}`);
}

export async function fetchAdminReturns(
  params: {
    status?: ReturnFilterTab | undefined;
    q?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminReturnsListResult> {
  const qs = buildReturnsQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/returns?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 404) {
    return {
      items: [],
      meta: {
        page: params.page ?? 1,
        limit: params.limit ?? 20,
        total: 0,
        totalPages: 1,
      },
      endpointUnavailable: true,
    };
  }

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildError(res.status, body, "Failed to load return queue");
  }

  const unwrapped = unwrapReturnsEnvelope(body, params.page ?? 1, params.limit ?? 20);
  return { ...unwrapped, endpointUnavailable: false };
}

export async function decideAdminReturn(
  returnId: string,
  payload: AdminReturnDecisionPayload,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<unknown> {
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/returns/${encodeURIComponent(returnId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        status: payload.status,
        notes: payload.notes.trim(),
        ...(payload.restoreStock !== undefined ? { restoreStock: payload.restoreStock } : {}),
      }),
    },
  );

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildError(res.status, body, "Failed to resolve return request");
  }

  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as { data?: unknown }).data !== undefined
  ) {
    return (body as { data: unknown }).data;
  }
  return body;
}
