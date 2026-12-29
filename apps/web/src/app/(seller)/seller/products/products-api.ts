import { type PetSpecies } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";
import { type UploadedProductImage } from "./product-image-upload";
import {
  type GstPercent,
  type ParsedProductVariant,
  type ProductBreedSize,
  type ProductLifeStage,
} from "./product-validation";

export type SellerProductStatus =
  "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ARCHIVED";

export interface SellerProductVariantItem {
  id: string;
  label: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stockCount: number;
  gstPercent: GstPercent;
}

export interface SellerProductItem {
  id: string;
  title: string;
  description: string;
  brand: string;
  category: string;
  species: PetSpecies;
  lifeStage: ProductLifeStage;
  breedSize: ProductBreedSize;
  isConsumable: boolean;
  consumableNotes?: string | undefined;
  status: SellerProductStatus;
  rejectionReason?: string | undefined;
  isAvailable: boolean;
  images: UploadedProductImage[];
  variants: SellerProductVariantItem[];
}

export interface SellerProductsMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SellerProductsResult {
  items: SellerProductItem[];
  meta: SellerProductsMeta;
}

export interface SaveSellerProductInput {
  title: string;
  description: string;
  brand: string;
  category: string;
  species: PetSpecies;
  lifeStage: ProductLifeStage;
  breedSize: ProductBreedSize;
  isConsumable: boolean;
  consumableNotes?: string | undefined;
  images: UploadedProductImage[];
  variants: ParsedProductVariant[];
  submitForReview: boolean;
}

const API_BASE = resolveApiBaseUrl();

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveTaxonomyUuid(
  endpoint: "categories" | "brands",
  nameOrId: string,
  fetchFn: typeof fetch,
  base: string,
): Promise<string> {
  const trimmed = nameOrId.trim();
  if (UUID_REGEX.test(trimmed)) {
    return trimmed;
  }
  const res = await fetchFn(`${base}/${endpoint}`, {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Failed to resolve ${endpoint} UUID for "${trimmed}" (HTTP ${res.status}).`);
  }
  const json = await safeReadJson(res);
  const items = unwrapProductsEnvelope(json).items as unknown as Array<{
    id?: string;
    name?: string;
    slug?: string;
  }>;
  const target = trimmed.toLowerCase();
  const match = items.find(
    (entry) =>
      entry.name?.trim().toLowerCase() === target || entry.slug?.trim().toLowerCase() === target,
  );
  if (!match?.id) {
    throw new Error(
      `No matching ${endpoint === "categories" ? "category" : "brand"} found for "${trimmed}".`,
    );
  }
  return match.id;
}

export function buildProductsQueryString(params: {
  search?: string | undefined;
  status?: "ALL" | SellerProductStatus | undefined;
  species?: "ALL" | Exclude<PetSpecies, "ALL"> | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();
  const search = params.search?.trim();
  if (search) query.set("search", search);
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.species && params.species !== "ALL") query.set("species", params.species);
  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.max(1, params.limit ?? 20)));
  return query.toString();
}

export function unwrapProductsEnvelope(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20,
): SellerProductsResult {
  if (Array.isArray(raw)) {
    return {
      items: raw as SellerProductItem[],
      meta: {
        page: fallbackPage,
        limit: fallbackLimit,
        total: raw.length,
        totalPages: Math.max(1, Math.ceil(raw.length / fallbackLimit)),
      },
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as { data?: unknown; meta?: Partial<SellerProductsMeta> };
    const items = Array.isArray(obj.data) ? (obj.data as SellerProductItem[]) : [];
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

function unwrapSingle<T>(raw: unknown): T {
  if (
    raw &&
    typeof raw === "object" &&
    "data" in raw &&
    (raw as { data?: unknown }).data !== undefined
  ) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

export async function fetchSellerProducts(
  params: {
    search?: string | undefined;
    status?: "ALL" | SellerProductStatus | undefined;
    species?: "ALL" | Exclude<PetSpecies, "ALL"> | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerProductsResult> {
  const qs = buildProductsQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/seller/products?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to load products (HTTP ${res.status}).`);
  }

  return unwrapProductsEnvelope(await safeReadJson(res), params.page ?? 1, params.limit ?? 20);
}

function mapBackendVariantToUi(raw: Record<string, unknown>): SellerProductVariantItem {
  const gstRateBps = typeof raw.gstRateBps === "number" ? raw.gstRateBps : undefined;
  const gstPercentRaw =
    typeof raw.gstPercent === "number"
      ? raw.gstPercent
      : gstRateBps !== undefined
        ? Math.round(gstRateBps / 100)
        : 18;
  return {
    id: String(raw.id ?? ""),
    label: String(raw.label ?? ""),
    sku: String(raw.sku ?? ""),
    mrpPaise: Number(raw.mrpPaise ?? 0),
    sellingPricePaise: Number(raw.sellingPricePaise ?? raw.pricePaise ?? 0),
    stockCount: Number(raw.stockCount ?? raw.stockQuantity ?? 0),
    gstPercent: gstPercentRaw as GstPercent,
  };
}

function normalizeProductItem(raw: SellerProductItem): SellerProductItem {
  const variants = Array.isArray(raw.variants)
    ? raw.variants.map((v) => mapBackendVariantToUi(v as unknown as Record<string, unknown>))
    : [];
  return { ...raw, variants };
}

export async function fetchSellerProductById(
  productId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerProductItem> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  // Backend currently exposes paginated GET /seller/products without a dedicated GET /seller/products/:id route.
  let currentPage = 1;
  let totalPages = 1;

  while (currentPage <= totalPages) {
    const res = await fetchFn(`${base}/seller/products?page=${currentPage}&limit=50`, {
      method: "GET",
      credentials: "include",
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error(`Seller access denied (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(`Failed to load product (HTTP ${res.status}).`);
    }

    const json = await safeReadJson(res);
    const envelope = unwrapProductsEnvelope(json, currentPage, 50);
    const found = envelope.items.find((item) => item.id === productId);
    if (found) {
      return normalizeProductItem(found);
    }

    const single = unwrapSingle<SellerProductItem | null>(json);
    if (single && typeof single === "object" && "id" in single && single.id === productId) {
      return normalizeProductItem(single);
    }

    totalPages = Math.max(1, envelope.meta.totalPages);
    if (envelope.items.length === 0) {
      break;
    }
    currentPage += 1;
  }

  throw new Error(`Product "${productId}" was not found in your catalog (HTTP 404).`);
}

export async function saveSellerProduct(
  productId: string | null,
  input: SaveSellerProductInput,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerProductItem> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const url = productId
    ? `${base}/seller/products/${encodeURIComponent(productId)}`
    : `${base}/seller/products`;

  const [categoryId, brandId] = await Promise.all([
    resolveTaxonomyUuid("categories", input.category, fetchFn, base),
    resolveTaxonomyUuid("brands", input.brand, fetchFn, base),
  ]);

  const productPayload = {
    categoryId,
    brandId,
    title: input.title,
    description: input.description,
    species: input.species,
    ...(productId === null ? { submitForModeration: input.submitForReview } : {}),
  };

  const res = await fetchFn(url, {
    method: productId ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(productPayload),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to save product (HTTP ${res.status}).`);
  }

  const saved = unwrapSingle<SellerProductItem>(await safeReadJson(res));

  // Sync variants against dedicated variant endpoints using live backend field names.
  if (saved?.id && input.variants.length > 0) {
    for (const variant of input.variants) {
      const isExisting = productId !== null && !variant.id.startsWith("tmp-");
      const variantUrl = isExisting
        ? `${base}/seller/variants/${encodeURIComponent(variant.id)}`
        : `${base}/seller/products/${encodeURIComponent(saved.id)}/variants`;
      const variantPayload = {
        sku: variant.sku,
        label: variant.label,
        mrpPaise: variant.mrpPaise,
        pricePaise: variant.sellingPricePaise,
        stockQuantity: variant.stockCount,
        gstRateBps: variant.gstPercent * 100,
      };
      const varRes = await fetchFn(variantUrl, {
        method: isExisting ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(variantPayload),
      });
      if (!varRes.ok) {
        throw new Error(`Failed to save variant "${variant.sku}" (HTTP ${varRes.status}).`);
      }
    }
  }

  return saved;
}

export async function toggleSellerProductAvailability(
  productId: string,
  isAvailable: boolean,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<void> {
  const res = await fetchFn(
    `${apiBaseUrl.replace(/\/+$/, "")}/seller/products/${encodeURIComponent(productId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ isAvailable }),
    },
  );

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to update availability (HTTP ${res.status}).`);
  }
}
