import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { catalogKeys } from "./query-keys";

export const SPECIES_OPTIONS = [
  { value: "dog", label: "Dog" },
  { value: "cat", label: "Cat" },
  { value: "bird", label: "Bird" },
  { value: "fish", label: "Fish" },
  { value: "small-pet", label: "Small Pet" },
] as const;

export const CATEGORY_OPTIONS = [
  { value: "food", label: "Food" },
  { value: "treats", label: "Treats" },
  { value: "litter", label: "Litter" },
  { value: "toys", label: "Toys" },
  { value: "grooming", label: "Grooming" },
  { value: "accessories", label: "Accessories" },
] as const;

export const BRAND_OPTIONS = [
  { value: "Royal Canin", label: "Royal Canin" },
  { value: "Drools", label: "Drools" },
  { value: "Whiskas", label: "Whiskas" },
  { value: "PurePaw", label: "PurePaw" },
  { value: "Himalaya", label: "Himalaya" },
  { value: "PawPlay", label: "PawPlay" },
  { value: "FeatherJoy", label: "FeatherJoy" },
  { value: "AquaLife", label: "AquaLife" },
  { value: "CozyBedding", label: "CozyBedding" },
] as const;

export const LIFE_STAGE_OPTIONS = [
  { value: "puppy-kitten", label: "Puppy / Kitten" },
  { value: "adult", label: "Adult" },
  { value: "senior", label: "Senior" },
  { value: "all", label: "All Life Stages" },
] as const;

export const BREED_SIZE_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
  { value: "all", label: "All Breeds" },
] as const;

export const SORT_OPTIONS = [
  { value: "relevance", label: "Relevance" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "rating", label: "Highest Rated" },
  { value: "newest", label: "Newest" },
] as const;

export type CatalogSort = (typeof SORT_OPTIONS)[number]["value"];

export interface CatalogFilters {
  species?: string | undefined;
  category?: string | undefined;
  brand?: string | undefined;
  lifeStage?: string | undefined;
  breedSize?: string | undefined;
  minPricePaise?: number | undefined;
  maxPricePaise?: number | undefined;
  inStock?: boolean | undefined;
  sort: CatalogSort;
  page: number;
  limit: number;
}

export const CatalogProductSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  brandName: z.string(),
  sellerName: z.string(),
  species: z.string(),
  category: z.string(),
  lifeStage: z.string(),
  breedSize: z.string(),
  pricePaise: z.number(),
  mrpPaise: z.number().optional(),
  rating: z.number(),
  reviewCount: z.number(),
  badgeLabel: z.string().optional(),
  inStock: z.boolean(),
  createdAt: z.string(),
});

export type CatalogProduct = z.infer<typeof CatalogProductSchema>;

export const CatalogListResponseSchema = z.object({
  items: z.array(CatalogProductSchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  totalPages: z.number(),
});

export type CatalogListResponse = z.infer<typeof CatalogListResponseSchema>;

export function parseCatalogSearchParams(
  params: URLSearchParams,
  locked?: { species?: string; category?: string },
): CatalogFilters {
  const minInr = Number(params.get("minPrice"));
  const maxInr = Number(params.get("maxPrice"));
  const pageRaw = Number(params.get("page"));
  const sortRaw = params.get("sort") ?? "relevance";
  const validSort = SORT_OPTIONS.some((s) => s.value === sortRaw)
    ? (sortRaw as CatalogSort)
    : "relevance";

  const species = locked?.species ?? (params.get("species") || undefined);
  const category = locked?.category ?? (params.get("category") || undefined);
  const brand = params.get("brand") || undefined;
  const lifeStage = params.get("lifeStage") || undefined;
  const breedSize = params.get("breedSize") || undefined;
  const inStock = params.get("inStock") === "true" ? true : undefined;

  return {
    ...(species ? { species } : {}),
    ...(category ? { category } : {}),
    ...(brand ? { brand } : {}),
    ...(lifeStage ? { lifeStage } : {}),
    ...(breedSize ? { breedSize } : {}),
    ...(Number.isFinite(minInr) && minInr > 0 ? { minPricePaise: Math.round(minInr * 100) } : {}),
    ...(Number.isFinite(maxInr) && maxInr > 0 ? { maxPricePaise: Math.round(maxInr * 100) } : {}),
    ...(inStock ? { inStock } : {}),
    sort: validSort,
    page: Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1,
    limit: 6,
  };
}

export function buildCatalogSearchParams(
  filters: CatalogFilters,
  locked?: { species?: string; category?: string },
): URLSearchParams {
  const params = new URLSearchParams();
  if (!locked?.species && filters.species) params.set("species", filters.species);
  if (!locked?.category && filters.category) params.set("category", filters.category);
  if (filters.brand) params.set("brand", filters.brand);
  if (filters.lifeStage) params.set("lifeStage", filters.lifeStage);
  if (filters.breedSize) params.set("breedSize", filters.breedSize);
  if (filters.minPricePaise && filters.minPricePaise > 0) {
    params.set("minPrice", String(Math.round(filters.minPricePaise / 100)));
  }
  if (filters.maxPricePaise && filters.maxPricePaise > 0) {
    params.set("maxPrice", String(Math.round(filters.maxPricePaise / 100)));
  }
  if (filters.inStock) params.set("inStock", "true");
  if (filters.sort !== "relevance") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function listCatalogProducts(
  filters: CatalogFilters,
  signal?: AbortSignal,
): Promise<CatalogListResponse> {
  return apiClient.get<CatalogListResponse>("/api/v1/catalog/products", {
    params: {
      species: filters.species,
      category: filters.category,
      brand: filters.brand,
      lifeStage: filters.lifeStage,
      breedSize: filters.breedSize,
      minPricePaise: filters.minPricePaise,
      maxPricePaise: filters.maxPricePaise,
      inStock: filters.inStock ? "true" : undefined,
      sort: filters.sort,
      page: filters.page,
      limit: filters.limit,
    },
    schema: CatalogListResponseSchema,
    skipAuthRefresh: true,
    ...(signal ? { signal } : {}),
  });
}

export const ProductVariantSchema = z.object({
  id: z.string(),
  label: z.string(),
  sku: z.string(),
  pricePaise: z.number(),
  mrpPaise: z.number().optional(),
  stockQuantity: z.number(),
  inStock: z.boolean(),
});

export type ProductVariant = z.infer<typeof ProductVariantSchema>;

export const ProductDetailSchema = CatalogProductSchema.extend({
  description: z.string(),
  images: z.array(z.string()),
  variants: z.array(ProductVariantSchema),
  attributes: z.record(z.string(), z.string()),
});

export type ProductDetail = z.infer<typeof ProductDetailSchema>;

export function getProductBySlug(slug: string, signal?: AbortSignal): Promise<ProductDetail> {
  return apiClient.get<ProductDetail>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`, {
    schema: ProductDetailSchema,
    skipAuthRefresh: true,
    ...(signal ? { signal } : {}),
  });
}

export function useProductDetailQuery(slug: string) {
  return useQuery({
    queryKey: [...catalogKeys.all, "detail", slug] as const,
    queryFn: ({ signal }) => getProductBySlug(slug, signal),
    enabled: slug.length > 0,
    retry: false,
    staleTime: 60_000,
  });
}

export function useCatalogProductsQuery(filters: CatalogFilters) {
  return useQuery({
    queryKey: [
      ...catalogKeys.all,
      "list",
      filters.species ?? "",
      filters.category ?? "",
      filters.brand ?? "",
      filters.lifeStage ?? "",
      filters.breedSize ?? "",
      filters.minPricePaise ?? 0,
      filters.maxPricePaise ?? 0,
      Boolean(filters.inStock),
      filters.sort,
      filters.page,
      filters.limit,
    ] as const,
    queryFn: ({ signal }) => listCatalogProducts(filters, signal),
    staleTime: 60_000,
  });
}
