import {
  IDEMPOTENCY_KEY_HEADER,
  resolveApiBaseUrl,
  safeReadJson,
} from "../../../../../lib/api-client";
import { unwrapAdminOrdersEnvelope, type AdminOrderItem } from "../admin-orders-api";
import { type LedgerAccountType, type LedgerDirection } from "./order-detail-validation";

export type PaymentStatus =
  "PENDING" | "AUTHORIZED" | "CAPTURED" | "FAILED" | "REFUNDED" | "PARTIALLY_REFUNDED";

export interface AdminOrderLineItemDetail {
  id: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  lineTotalPaise: string;
}

export interface AdminOrderSubOrderDetail {
  id: string;
  subOrderNumber: string;
  sellerId: string;
  sellerName: string;
  status: string;
  subtotalPaise: string;
  deliveryFeePaise: string;
  commissionPaise: string;
  sellerNetPaise: string;
  refundedPaise?: string | undefined;
  courierName?: string | null | undefined;
  trackingNumber?: string | null | undefined;
  items?: AdminOrderLineItemDetail[] | undefined;
}

export interface AdminOrderCustomerSnapshot {
  name?: string | null | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  addressLine?: string | null | undefined;
  pincode?: string | null | undefined;
  city?: string | null | undefined;
}

export interface AdminOrderPaymentInfo {
  razorpayPaymentId?: string | null | undefined;
  razorpayOrderId?: string | null | undefined;
  status?: PaymentStatus | undefined;
  amountPaise?: string | undefined;
}

export interface AdminOrderDetail {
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
  createdAt: string;
  subOrders: AdminOrderSubOrderDetail[];
  customer?: AdminOrderCustomerSnapshot | undefined;
  payment?: AdminOrderPaymentInfo | undefined;
  hydratedFromList?: boolean | undefined;
}

export interface LedgerEntryItem {
  id: string;
  transactionGroupId: string;
  orderId?: string | null | undefined;
  subOrderId?: string | null | undefined;
  sellerId?: string | null | undefined;
  accountType: LedgerAccountType;
  direction: LedgerDirection;
  amountPaise: string;
  description: string;
  createdAt: string;
}

export interface LedgerFetchResult {
  entries: LedgerEntryItem[];
  endpointUnavailable: boolean;
}

export interface AdminRefundRequestPayload {
  reason: string;
  amountPaise?: number | undefined;
  restoreStock?: boolean | undefined;
}

export interface AdminRefundResult {
  subOrderId: string;
  refundAmountPaise: string;
  gatewayRefundId: string;
  status: "REFUNDED";
  paymentStatus: "REFUNDED" | "PARTIALLY_REFUNDED";
  stockRestored: boolean;
}

export class AdminOrderDetailApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "ADMIN_ORDER_DETAIL_ERROR") {
    super(message);
    this.name = "AdminOrderDetailApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

function unwrapData<T>(body: unknown): T {
  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as { data?: unknown }).data !== undefined
  ) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function buildError(status: number, body: unknown, fallback: string): AdminOrderDetailApiError {
  const errObj =
    body && typeof body === "object"
      ? (body as { error?: { code?: string; message?: string }; message?: string })
      : null;
  if (status === 401) {
    return new AdminOrderDetailApiError(
      "Your admin session has expired. Please sign in again.",
      401,
      errObj?.error?.code ?? "UNAUTHORIZED",
    );
  }
  if (status === 403) {
    return new AdminOrderDetailApiError(
      "You do not have ADMIN permissions for this order action.",
      403,
      errObj?.error?.code ?? "FORBIDDEN",
    );
  }
  if (status === 404) {
    return new AdminOrderDetailApiError(
      errObj?.error?.message ?? "Order not found.",
      404,
      errObj?.error?.code ?? "NOT_FOUND",
    );
  }
  if (status === 409) {
    return new AdminOrderDetailApiError(
      errObj?.error?.message ??
        errObj?.message ??
        "Refund conflict — this sub-order may already be refunded or locked.",
      409,
      errObj?.error?.code ?? "CONFLICT",
    );
  }
  const msg = errObj?.error?.message ?? errObj?.message ?? `${fallback} (HTTP ${status}).`;
  return new AdminOrderDetailApiError(msg, status, errObj?.error?.code ?? `HTTP_${status}`);
}

function fromListOrder(order: AdminOrderItem): AdminOrderDetail {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
    cityId: order.cityId,
    cityName: order.cityName,
    status: order.status,
    subtotalPaise: order.subtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    discountPaise: order.discountPaise,
    totalPaise: order.totalPaise,
    createdAt: order.createdAt,
    subOrders: order.subOrders.map((so) => ({
      id: so.id,
      subOrderNumber: so.subOrderNumber,
      sellerId: so.sellerId,
      sellerName: so.sellerName,
      status: so.status,
      subtotalPaise: so.subtotalPaise,
      deliveryFeePaise: so.deliveryFeePaise,
      commissionPaise: so.commissionPaise,
      sellerNetPaise: so.sellerNetPaise,
    })),
    hydratedFromList: true,
  };
}

export async function fetchAdminOrderDetail(
  orderId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminOrderDetail> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const res = await fetchFn(`${base}/admin/orders/${encodeURIComponent(orderId)}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.ok) {
    const body = await safeReadJson(res);
    return unwrapData<AdminOrderDetail>(body);
  }

  if (res.status !== 404) {
    const errBody = await safeReadJson(res);
    throw buildError(res.status, errBody, "Failed to load order detail");
  }

  // Fallback: Backend currently exposes GET /admin/orders (list) without GET /admin/orders/:id.
  let currentPage = 1;
  let totalPages = 1;
  while (currentPage <= totalPages) {
    const listRes = await fetchFn(`${base}/admin/orders?page=${currentPage}&limit=50`, {
      method: "GET",
      credentials: "include",
    });
    const listBody = await safeReadJson(listRes);
    if (!listRes.ok) {
      throw buildError(listRes.status, listBody, "Failed to load order detail");
    }
    const envelope = unwrapAdminOrdersEnvelope(listBody, currentPage, 50);
    const match = envelope.items.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (match) {
      return fromListOrder(match);
    }
    totalPages = Math.max(1, envelope.meta.totalPages);
    if (envelope.items.length === 0) {
      break;
    }
    currentPage += 1;
  }

  throw buildError(404, null, "Order not found");
}

export async function fetchOrderLedgerEntries(
  orderId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<LedgerFetchResult> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const res = await fetchFn(`${base}/admin/orders/${encodeURIComponent(orderId)}/ledger`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 404) {
    return { entries: [], endpointUnavailable: true };
  }

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildError(res.status, body, "Failed to load double-entry ledger");
  }

  const data = unwrapData<LedgerEntryItem[]>(body);
  return {
    entries: Array.isArray(data) ? data : [],
    endpointUnavailable: false,
  };
}

export async function initiateSubOrderRefund(
  subOrderId: string,
  payload: AdminRefundRequestPayload,
  idempotencyKey: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminRefundResult> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const requestBody: AdminRefundRequestPayload = {
    reason: payload.reason.trim(),
    restoreStock: Boolean(payload.restoreStock),
    ...(payload.amountPaise !== undefined ? { amountPaise: payload.amountPaise } : {}),
  };

  const res = await fetchFn(`${base}/admin/sub-orders/${encodeURIComponent(subOrderId)}/refund`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [IDEMPOTENCY_KEY_HEADER]: idempotencyKey,
    },
    credentials: "include",
    body: JSON.stringify(requestBody),
  });

  const body = await safeReadJson(res);
  if (!res.ok) {
    throw buildError(res.status, body, "Failed to initiate refund");
  }

  return unwrapData<AdminRefundResult>(body);
}
