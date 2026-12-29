import { type PetSpecies } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export type ModerationStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ARCHIVED";

export interface ModerationImageItem {
  objectKey: string;
  publicUrl: string;
  isPrimary: boolean;
}

export interface ModerationVariantItem {
  id: string;
  label: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stockCount: number;
}

export interface ModerationProductItem {
  id: string;
  title: string;
  sellerName: string;
  city: string;
  brand: string;
  category: string;
  species: PetSpecies;
  lifeStage: string;
  isConsumable: boolean;
  consumableNotes?: string | undefined;
  status: ModerationStatus;
  rejectionReason?: string | undefined;
  images: ModerationImageItem[];
  variants: ModerationVariantItem[];
}

export interface ModerationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ModerationListResult {
  items: ModerationProductItem[];
  meta: ModerationMeta;
}

export const DELIST_REASON_PRESETS = [
  "Missing consumable expiry/ingredients",
  "Misleading pricing",
  "Prohibited item",
  "Low-quality images",
] as const;

export const MIN_DELIST_REASON_LENGTH = 5;

const API_BASE = resolveApiBaseUrl();

export function validateDelistReason(reason: string): {
  valid: boolean;
  trimmed: string;
  error?: string | undefined;
} {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_DELIST_REASON_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Delist reason must be at least ${MIN_DELIST_REASON_LENGTH} characters.`,
    };
  }
  return { valid: true, trimmed };
}

export function buildModerationQueryString(params: {
  status?: "ALL" | ModerationStatus | undefined;
  species?: "ALL" | Exclude<PetSpecies, "ALL"> | undefined;
  consumableOnly?: boolean | undefined;
  search?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.species && params.species !== "ALL") query.set("species", params.species);
  if (params.consumableOnly) query.set("isConsumable", "true");
  const search = params.search?.trim();
  if (search) query.set("search", search);
  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.max(1, params.limit ?? 20)));
  return query.toString();
}

export function unwrapModerationEnvelope(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): ModerationListResult {
  if (Array.isArray(raw)) {
    return {
      items: raw as ModerationProductItem[],
      meta: {
        page: fallbackPage,
        limit: fallbackLimit,
        total: raw.length,
        totalPages: Math.max(1, Math.ceil(raw.length / fallbackLimit)),
      },
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as { data?: unknown; meta?: Partial<ModerationMeta> };
    const items = Array.isArray(obj.data) ? (obj.data as ModerationProductItem[]) : [];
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

export function applyModerationTransition(
  items: readonly ModerationProductItem[],
  productId: string,
  nextStatus: ModerationStatus,
  rejectionReason?: string | undefined,
): ModerationProductItem[] {
  return items.map((item) => {
    if (item.id !== productId) return item;
    if (nextStatus === "REJECTED" || nextStatus === "ARCHIVED") {
      return {
        ...item,
        status: nextStatus,
        rejectionReason,
      };
    }
    const { rejectionReason: _removed, ...rest } = item;
    return {
      ...rest,
      status: nextStatus,
    };
  });
}

export async function fetchModerationProducts(
  params: {
    status?: "ALL" | ModerationStatus | undefined;
    species?: "ALL" | Exclude<PetSpecies, "ALL"> | undefined;
    consumableOnly?: boolean | undefined;
    search?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<ModerationListResult> {
  const qs = buildModerationQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/moderation/products?${qs}`, {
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
    throw new Error(`Failed to load moderation queue (HTTP ${res.status}).`);
  }

  return unwrapModerationEnvelope(await safeReadJson(res), params.page ?? 1, params.limit ?? 20);
}

export async function approveModerationProduct(
  productId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<void> {
  const res = await fetchFn(
    `${apiBaseUrl.replace(/\/+$/, "")}/admin/products/${encodeURIComponent(productId)}/moderate`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "APPROVED" }),
    },
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to approve product (HTTP ${res.status}).`);
  }
}

export async function delistModerationProduct(
  productId: string,
  reason: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ reason: string }> {
  const check = validateDelistReason(reason);
  if (!check.valid) {
    throw new Error(check.error ?? "Invalid delist reason.");
  }

  const res = await fetchFn(
    `${apiBaseUrl.replace(/\/+$/, "")}/admin/products/${encodeURIComponent(productId)}/moderate`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "REJECTED", reason: check.trimmed }),
    },
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to delist product (HTTP ${res.status}).`);
  }

  return { reason: check.trimmed };
}

export async function relistModerationProduct(
  productId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<void> {
  const res = await fetchFn(
    `${apiBaseUrl.replace(/\/+$/, "")}/admin/products/${encodeURIComponent(productId)}/moderate`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "APPROVED" }),
    },
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to relist product (HTTP ${res.status}).`);
  }
}
