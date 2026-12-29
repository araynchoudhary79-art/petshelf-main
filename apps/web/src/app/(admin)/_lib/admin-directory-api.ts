import { type SellerKycStatus } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../lib/api-client";

export type CustomerAccountStatus = "ACTIVE" | "SUSPENDED";
export type SellerOperationalStatus = "ACTIVE" | "PAUSED" | "SUSPENDED";

export interface AdminCustomerItem {
  id: string;
  name: string;
  phone: string;
  email?: string | undefined;
  status: CustomerAccountStatus;
  ordersCount: number;
  lifetimeSpendPaise: number;
  joinedAt: string;
  suspensionReason?: string | undefined;
}

export interface AdminSellerItem {
  id: string;
  storeName: string;
  ownerName: string;
  primaryPin: string;
  kycStatus: SellerKycStatus;
  operationalStatus: SellerOperationalStatus;
  serviceablePinsCount: number;
  sameDayCutoff: string;
  suspensionReason?: string | undefined;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedDirectoryResult<T> {
  items: T[];
  meta: PaginationMeta;
}

export const MIN_SUSPEND_REASON_LENGTH = 5;

const API_BASE = resolveApiBaseUrl();

export function validateSuspendReason(reason: string): {
  valid: boolean;
  trimmed: string;
  error?: string | undefined;
} {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_SUSPEND_REASON_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Suspension reason must be at least ${MIN_SUSPEND_REASON_LENGTH} characters.`,
    };
  }
  return { valid: true, trimmed };
}

export function buildDirectoryQueryString(params: {
  search?: string | undefined;
  status?: string | undefined;
  kycStatus?: string | undefined;
  operationalStatus?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();

  const search = params.search?.trim();
  if (search) query.set("q", search);

  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.kycStatus && params.kycStatus !== "ALL") query.set("kycStatus", params.kycStatus);
  if (params.operationalStatus && params.operationalStatus !== "ALL") {
    query.set("operationalStatus", params.operationalStatus);
  }

  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.max(1, params.limit ?? 20)));

  return query.toString();
}

export function unwrapPaginatedEnvelope<T>(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): PaginatedDirectoryResult<T> {
  if (Array.isArray(raw)) {
    return {
      items: raw as T[],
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
      meta?: Partial<PaginationMeta>;
    };
    const items = Array.isArray(obj.data) ? (obj.data as T[]) : [];
    const total = obj.meta?.total ?? items.length;
    const limit = obj.meta?.limit ?? fallbackLimit;
    const page = obj.meta?.page ?? fallbackPage;
    const totalPages = obj.meta?.totalPages ?? Math.max(1, Math.ceil(total / limit));

    return {
      items,
      meta: { page, limit, total, totalPages },
    };
  }

  return {
    items: [],
    meta: { page: fallbackPage, limit: fallbackLimit, total: 0, totalPages: 1 },
  };
}

export async function fetchAdminCustomers(
  params: {
    search?: string | undefined;
    status?: "ALL" | CustomerAccountStatus | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<PaginatedDirectoryResult<AdminCustomerItem>> {
  const qs = buildDirectoryQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/users?${qs}`, {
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
    };
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to load customers (HTTP ${res.status}).`);
  }

  return unwrapPaginatedEnvelope<AdminCustomerItem>(
    await safeReadJson(res),
    params.page ?? 1,
    params.limit ?? 20,
  );
}

export async function updateCustomerAccountStatus(
  userId: string,
  action: "SUSPEND" | "REACTIVATE",
  reason?: string | undefined,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ status: CustomerAccountStatus; reason?: string | undefined }> {
  let trimmedReason: string | undefined;
  if (action === "SUSPEND") {
    const check = validateSuspendReason(reason ?? "");
    if (!check.valid) {
      throw new Error(check.error ?? "Suspension reason is required.");
    }
    trimmedReason = check.trimmed;
  }

  const isActive = action === "REACTIVATE";
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/users/${encodeURIComponent(userId)}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        isActive,
        ...(trimmedReason ? { reason: trimmedReason } : {}),
      }),
    },
  );

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to update customer status (HTTP ${res.status}).`);
  }

  return {
    status: action === "SUSPEND" ? "SUSPENDED" : "ACTIVE",
    reason: trimmedReason,
  };
}

export async function fetchAdminSellers(
  params: {
    search?: string | undefined;
    kycStatus?: "ALL" | SellerKycStatus | undefined;
    operationalStatus?: "ALL" | SellerOperationalStatus | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<PaginatedDirectoryResult<AdminSellerItem>> {
  const qs = buildDirectoryQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/sellers?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to load sellers (HTTP ${res.status}).`);
  }

  return unwrapPaginatedEnvelope<AdminSellerItem>(
    await safeReadJson(res),
    params.page ?? 1,
    params.limit ?? 20,
  );
}

export async function updateSellerStoreStatus(
  sellerId: string,
  action: "SUSPEND" | "REACTIVATE",
  reason?: string | undefined,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ operationalStatus: SellerOperationalStatus; reason?: string | undefined }> {
  let trimmedReason: string | undefined;
  if (action === "SUSPEND") {
    const check = validateSuspendReason(reason ?? "");
    if (!check.valid) {
      throw new Error(check.error ?? "Suspension reason is required.");
    }
    trimmedReason = check.trimmed;
  }

  const nextStatus = action === "SUSPEND" ? "SUSPENDED" : "APPROVED";
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/sellers/${encodeURIComponent(sellerId)}/kyc`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        status: nextStatus,
        ...(trimmedReason ? { reason: trimmedReason } : {}),
      }),
    },
  );

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to update seller store status (HTTP ${res.status}).`);
  }

  return {
    operationalStatus: action === "SUSPEND" ? "SUSPENDED" : "ACTIVE",
    reason: trimmedReason,
  };
}
