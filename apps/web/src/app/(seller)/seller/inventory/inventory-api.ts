import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

export type StockStatus = "OUT_OF_STOCK" | "LOW_STOCK" | "IN_STOCK";
export type StockFilter = "ALL" | StockStatus;

export interface InventoryVariantItem {
  id: string;
  productId: string;
  productTitle: string;
  label: string;
  sku: string;
  stockQuantity: number;
  pricePaise: number;
}

const API_BASE = resolveApiBaseUrl();

export function classifyStockStatus(
  stockQuantity: number,
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD,
): StockStatus {
  if (stockQuantity <= 0) {
    return "OUT_OF_STOCK";
  }
  if (stockQuantity <= threshold) {
    return "LOW_STOCK";
  }
  return "IN_STOCK";
}

export function summarizeStockAlerts(
  items: readonly InventoryVariantItem[],
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD,
): { outOfStockCount: number; lowStockCount: number } {
  let outOfStockCount = 0;
  let lowStockCount = 0;

  for (const item of items) {
    const status = classifyStockStatus(item.stockQuantity, threshold);
    if (status === "OUT_OF_STOCK") {
      outOfStockCount += 1;
    } else if (status === "LOW_STOCK") {
      lowStockCount += 1;
    }
  }

  return { outOfStockCount, lowStockCount };
}

export function validateStockQuantity(raw: string | number): {
  valid: boolean;
  value?: number | undefined;
  error?: string | undefined;
} {
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    return { valid: false, error: "Stock must be a non-negative integer." };
  }
  const value = Number(str);
  if (!Number.isSafeInteger(value) || value < 0) {
    return { valid: false, error: "Stock must be a valid non-negative integer." };
  }
  return { valid: true, value };
}

export function applyOptimisticStockUpdate(
  items: readonly InventoryVariantItem[],
  variantId: string,
  stockQuantity: number,
): InventoryVariantItem[] {
  return items.map((item) => (item.id === variantId ? { ...item, stockQuantity } : item));
}

function unwrapEnvelope<T>(raw: unknown): T {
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

export async function fetchSellerInventory(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<InventoryVariantItem[]> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/seller/products?page=1&limit=100`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to load seller inventory (HTTP ${res.status}).`);
  }

  const products = unwrapEnvelope<
    Array<{
      id: string;
      title: string;
      variants?: Array<{
        id: string;
        label: string;
        sku: string;
        stockCount?: number;
        stockQuantity?: number;
        sellingPricePaise?: number;
        pricePaise?: number;
      }>;
    }>
  >(await safeReadJson(res));

  if (!Array.isArray(products)) {
    return [];
  }

  const rows: InventoryVariantItem[] = [];
  for (const product of products) {
    for (const v of product.variants ?? []) {
      rows.push({
        id: v.id,
        productId: product.id,
        productTitle: product.title,
        label: v.label,
        sku: v.sku,
        stockQuantity: v.stockQuantity ?? v.stockCount ?? 0,
        pricePaise: v.pricePaise ?? v.sellingPricePaise ?? 0,
      });
    }
  }
  return rows;
}

export async function updateVariantInventory(
  variantId: string,
  stockQuantity: number,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ id: string; stockQuantity: number }> {
  const check = validateStockQuantity(stockQuantity);
  if (!check.valid || check.value === undefined) {
    throw new Error(check.error ?? "Invalid stock quantity.");
  }

  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/seller/variants/${encodeURIComponent(variantId)}/inventory`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ stockQuantity: check.value }),
    },
  );

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to update inventory for variant (HTTP ${res.status}).`);
  }

  const data = unwrapEnvelope<{ id?: string; stockQuantity?: number }>(await safeReadJson(res));
  return {
    id: data.id ?? variantId,
    stockQuantity: data.stockQuantity ?? check.value,
  };
}
