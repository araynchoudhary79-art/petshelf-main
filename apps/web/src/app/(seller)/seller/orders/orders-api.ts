import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";
import { type OrderInboxTab, type SubOrderStatus } from "./orders-validation";

export interface SellerOrderLineItem {
  id: string;
  variantId: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  isConsumable?: boolean | undefined;
}

export interface SellerSubOrderSummary {
  id: string;
  subOrderNumber: string;
  orderNumber: string;
  status: SubOrderStatus;
  itemCount: number;
  subtotalPaise: number;
  commissionPaise: number;
  sellerNetPaise: number;
  destinationCity: string | null;
  destinationPincode: string | null;
  courierName: string | null;
  trackingNumber: string | null;
  createdAt: string;
}

export interface SellerSubOrderDetail extends SellerSubOrderSummary {
  recipientName: string | null;
  cancelledReason: string | null;
  deliveredAt: string | null;
  items: SellerOrderLineItem[];
  allowedNextStatuses: string[];
}

export interface SellerOrdersMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SellerSubOrdersResult {
  items: SellerSubOrderSummary[];
  meta: SellerOrdersMeta;
}

export interface UpdateSubOrderStatusPayload {
  status: SubOrderStatus;
  courierName?: string | undefined;
  trackingNumber?: string | undefined;
  batchExpiryNotes?: string | undefined;
  cancellationReason?: string | undefined;
}

export class SellerOrdersApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "SELLER_ORDERS_ERROR") {
    super(message);
    this.name = "SellerOrdersApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

export function buildSubOrdersQueryString(params: {
  status?: OrderInboxTab | undefined;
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

export function unwrapSubOrdersEnvelope(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): SellerSubOrdersResult {
  if (Array.isArray(raw)) {
    return {
      items: raw as SellerSubOrderSummary[],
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
      meta?: Partial<SellerOrdersMeta>;
    };
    const items = Array.isArray(obj.data) ? (obj.data as SellerSubOrderSummary[]) : [];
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

function buildApiError(status: number, body: unknown, fallback: string): SellerOrdersApiError {
  const errObj =
    body && typeof body === "object"
      ? (body as { error?: { code?: string; message?: string }; message?: string })
      : null;

  if (status === 401) {
    return new SellerOrdersApiError(
      "Your seller session has expired. Please sign in again.",
      401,
      errObj?.error?.code ?? "UNAUTHORIZED",
    );
  }
  if (status === 403) {
    return new SellerOrdersApiError(
      "You do not have permission to access these seller orders.",
      403,
      errObj?.error?.code ?? "FORBIDDEN",
    );
  }
  const msg = errObj?.error?.message ?? errObj?.message ?? `${fallback} (HTTP ${status}).`;
  return new SellerOrdersApiError(msg, status, errObj?.error?.code ?? `HTTP_${status}`);
}

export async function fetchSellerSubOrders(
  params: {
    status?: OrderInboxTab | undefined;
    q?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerSubOrdersResult> {
  const qs = buildSubOrdersQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/seller/sub-orders?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildApiError(res.status, body, "Failed to load seller orders");
  }

  return unwrapSubOrdersEnvelope(body, params.page ?? 1, params.limit ?? 20);
}

export async function fetchSellerSubOrderDetail(
  subOrderId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerSubOrderDetail> {
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/seller/sub-orders/${encodeURIComponent(subOrderId)}`,
    {
      method: "GET",
      credentials: "include",
    },
  );

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildApiError(res.status, body, "Failed to load sub-order details");
  }

  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as { data?: unknown }).data !== undefined
  ) {
    return (body as { data: SellerSubOrderDetail }).data;
  }
  return body as SellerSubOrderDetail;
}

export async function updateSellerSubOrderStatus(
  subOrderId: string,
  payload: UpdateSubOrderStatusPayload,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerSubOrderDetail> {
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/seller/sub-orders/${encodeURIComponent(subOrderId)}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    },
  );

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildApiError(res.status, body, "Failed to update sub-order status");
  }

  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as { data?: unknown }).data !== undefined
  ) {
    return (body as { data: SellerSubOrderDetail }).data;
  }
  return body as SellerSubOrderDetail;
}
