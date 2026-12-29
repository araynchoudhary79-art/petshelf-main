import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export const ADMIN_ORDER_STATUSES = [
  "ALL",
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PARTIALLY_FULFILLED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type AdminOrderStatusFilter = (typeof ADMIN_ORDER_STATUSES)[number];

export interface AdminOrderSubOrderSummary {
  id: string;
  subOrderNumber: string;
  sellerId: string;
  sellerName: string;
  status: string;
  subtotalPaise: string;
  deliveryFeePaise: string;
  commissionPaise: string;
  sellerNetPaise: string;
}

export interface AdminOrderItem {
  id: string;
  orderNumber: string;
  userId: string;
  cityId: string;
  cityName: string;
  status: string;
  subtotalPaise: string;
  deliveryFeePaise: string;
  discountPaise: string;
  totalPaise: string;
  subOrders: AdminOrderSubOrderSummary[];
  createdAt: string;
}

export interface AdminOrdersMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminOrdersResult {
  items: AdminOrderItem[];
  meta: AdminOrdersMeta;
}

export class AdminOrdersApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "ADMIN_ORDERS_ERROR") {
    super(message);
    this.name = "AdminOrdersApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

export function buildAdminOrdersQueryString(params: {
  status?: AdminOrderStatusFilter | undefined;
  sellerId?: string | undefined;
  search?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  const sellerId = params.sellerId?.trim();
  if (sellerId) {
    query.set("sellerId", sellerId);
  }
  const search = params.search?.trim();
  if (search) {
    query.set("search", search);
  }
  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.min(50, Math.max(1, params.limit ?? 20))));
  return query.toString();
}

export function unwrapAdminOrdersEnvelope(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): AdminOrdersResult {
  if (Array.isArray(raw)) {
    return {
      items: raw as AdminOrderItem[],
      meta: {
        page: fallbackPage,
        limit: fallbackLimit,
        total: raw.length,
        totalPages: Math.max(1, Math.ceil(raw.length / fallbackLimit)),
      },
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as {
      data?: unknown;
      meta?: Partial<AdminOrdersMeta>;
    };
    const items = Array.isArray(obj.data) ? (obj.data as AdminOrderItem[]) : [];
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

export async function fetchAdminOrders(
  params: {
    status?: AdminOrderStatusFilter | undefined;
    sellerId?: string | undefined;
    search?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminOrdersResult> {
  const qs = buildAdminOrdersQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/orders?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  const body = await safeReadJson(res);
  if (!res.ok) {
    const errObj =
      body && typeof body === "object"
        ? (body as { error?: { code?: string; message?: string }; message?: string })
        : null;
    if (res.status === 401) {
      throw new AdminOrdersApiError(
        "Your admin session has expired. Please sign in again.",
        401,
        errObj?.error?.code ?? "UNAUTHORIZED",
      );
    }
    if (res.status === 403) {
      throw new AdminOrdersApiError(
        "You do not have permission to view marketplace orders.",
        403,
        errObj?.error?.code ?? "FORBIDDEN",
      );
    }
    const msg =
      errObj?.error?.message ??
      errObj?.message ??
      `Failed to load marketplace orders (HTTP ${res.status}).`;
    throw new AdminOrdersApiError(msg, res.status, errObj?.error?.code ?? `HTTP_${res.status}`);
  }

  return unwrapAdminOrdersEnvelope(body, params.page ?? 1, params.limit ?? 20);
}
