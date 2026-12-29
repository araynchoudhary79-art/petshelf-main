import { type PetSpecies } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../lib/api-client";

export interface AdminCategoryItem {
  id: string;
  name: string;
  slug: string;
  species: PetSpecies;
  mappedSpecies?: PetSpecies[] | undefined;
  parentId?: string | null | undefined;
  isConsumable: boolean;
  returnWindowDays: number;
  isActive: boolean;
}

export interface AdminBrandItem {
  id: string;
  name: string;
  slug: string;
  description?: string | undefined;
  websiteUrl?: string | undefined;
  logoUrl?: string | undefined;
  isActive: boolean;
  isFeatured?: boolean | undefined;
}

export interface CategoryFormInput {
  name: string;
  slug: string;
  parentId: string;
  mappedSpecies: PetSpecies[];
  isConsumable: boolean;
  returnWindowDays: string;
  isActive: boolean;
}

export interface BrandFormInput {
  name: string;
  slug: string;
  description: string;
  websiteUrl: string;
  logoUrl: string;
  isActive: boolean;
}

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const API_BASE = resolveApiBaseUrl();

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function validateCategoryInput(input: CategoryFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof CategoryFormInput, string>>;
  normalizedSlug: string;
  returnWindowDays: number;
} {
  const errors: Partial<Record<keyof CategoryFormInput, string>> = {};
  const trimmedName = input.name.trim();
  const normalizedSlug = normalizeSlug(input.slug || trimmedName);

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    errors.name = "Category name must be between 2 and 100 characters.";
  }
  if (!SLUG_REGEX.test(normalizedSlug)) {
    errors.slug = "Slug must be lowercase kebab-case (e.g. dog-food).";
  }
  if (input.mappedSpecies.length === 0) {
    errors.mappedSpecies = "Select at least one pet species.";
  }

  const rawDays = input.returnWindowDays.trim();
  const parsedDays = rawDays === "" ? 0 : Number(rawDays);
  if (!Number.isInteger(parsedDays) || parsedDays < 0 || parsedDays > 365) {
    errors.returnWindowDays = "Return window must be an integer between 0 and 365 days.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedSlug,
    returnWindowDays: Number.isInteger(parsedDays) && parsedDays >= 0 ? parsedDays : 0,
  };
}

export function validateBrandInput(input: BrandFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof BrandFormInput, string>>;
  normalizedSlug: string;
} {
  const errors: Partial<Record<keyof BrandFormInput, string>> = {};
  const trimmedName = input.name.trim();
  const normalizedSlug = normalizeSlug(input.slug || trimmedName);

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    errors.name = "Brand name must be between 2 and 100 characters.";
  }
  if (!SLUG_REGEX.test(normalizedSlug)) {
    errors.slug = "Slug must be lowercase kebab-case (e.g. royal-canin).";
  }
  const website = input.websiteUrl.trim();
  if (website && !/^https?:\/\/.+/i.test(website)) {
    errors.websiteUrl = "Website URL must start with http:// or https://.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedSlug,
  };
}

export function unwrapTaxonomyEnvelope<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    return raw as T[];
  }
  if (raw && typeof raw === "object" && "data" in raw) {
    const data = (raw as { data?: unknown }).data;
    if (Array.isArray(data)) {
      return data as T[];
    }
  }
  return [];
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

async function mapHttpError(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401 || res.status === 403) {
    return new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (res.status === 409) {
    return new Error("A record with this slug already exists (HTTP 409).");
  }
  const body = (await safeReadJson(res)) as {
    error?: { message?: string };
    message?: string;
  } | null;
  return new Error(body?.error?.message ?? body?.message ?? `${fallback} (HTTP ${res.status}).`);
}

export async function fetchCategories(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminCategoryItem[]> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/categories`, {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw await mapHttpError(res, "Failed to load categories");
  }
  return unwrapTaxonomyEnvelope<AdminCategoryItem>(await safeReadJson(res));
}

export async function createCategory(
  payload: {
    name: string;
    slug: string;
    species: PetSpecies;
    mappedSpecies?: PetSpecies[] | undefined;
    parentId?: string | null | undefined;
    isConsumable?: boolean | undefined;
    returnWindowDays?: number | undefined;
    isActive?: boolean | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminCategoryItem> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/categories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await mapHttpError(res, "Failed to create category");
  }
  return unwrapSingle<AdminCategoryItem>(await safeReadJson(res));
}

export async function updateCategory(
  categoryId: string,
  payload: {
    name?: string | undefined;
    slug?: string | undefined;
    parentId?: string | null | undefined;
    mappedSpecies?: PetSpecies[] | undefined;
    isConsumable?: boolean | undefined;
    returnWindowDays?: number | undefined;
    isActive?: boolean | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminCategoryItem> {
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/categories/${encodeURIComponent(categoryId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw await mapHttpError(res, "Failed to update category");
  }
  return unwrapSingle<AdminCategoryItem>(await safeReadJson(res));
}

export async function fetchBrands(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminBrandItem[]> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/brands`, {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw await mapHttpError(res, "Failed to load brands");
  }
  return unwrapTaxonomyEnvelope<AdminBrandItem>(await safeReadJson(res));
}

export async function createBrand(
  payload: {
    name: string;
    slug: string;
    description?: string | undefined;
    websiteUrl?: string | undefined;
    logoUrl?: string | undefined;
    isActive?: boolean | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<AdminBrandItem> {
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/brands`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await mapHttpError(res, "Failed to create brand");
  }
  return unwrapSingle<AdminBrandItem>(await safeReadJson(res));
}
