import type { CatalogFilterQuery, ReviewsQuery } from "@petshelf/shared-types";

/**
 * TanStack Query key factories aligned with `apps/api/openapi.json`.
 * Keep query keys hierarchical so broad invalidations (e.g. `orderKeys.all`)
 * cleanly invalidate all descendant queries.
 */

export const healthKeys = {
  all: ["health"] as const,
  check: () => [...healthKeys.all, "check"] as const,
};

export const authKeys = {
  all: ["auth"] as const,
  me: () => [...authKeys.all, "me"] as const,
};

export const addressKeys = {
  all: ["addresses"] as const,
  list: () => [...addressKeys.all, "list"] as const,
};

export const cartKeys = {
  all: ["cart"] as const,
  detail: () => [...cartKeys.all, "detail"] as const,
};

export const orderKeys = {
  all: ["orders"] as const,
  list: () => [...orderKeys.all, "list"] as const,
  detail: (orderId: string) => [...orderKeys.all, "detail", orderId] as const,
};

export const wishlistKeys = {
  all: ["wishlist"] as const,
  list: () => [...wishlistKeys.all, "list"] as const,
};

export const reviewKeys = {
  all: ["reviews"] as const,
  byProduct: (productId: string, query?: Partial<ReviewsQuery>) =>
    [...reviewKeys.all, "product", productId, query ?? {}] as const,
};

/**
 * Reserved key factory for catalog endpoints once backend response contracts
 * leave stub status in `apps/api/openapi.json`.
 */
export const catalogKeys = {
  all: ["catalog"] as const,
  products: (filters?: Partial<CatalogFilterQuery>) =>
    [...catalogKeys.all, "products", filters ?? {}] as const,
};

export const cityKeys = {
  all: ["cities"] as const,
  list: () => [...cityKeys.all, "list"] as const,
};

export const serviceabilityKeys = {
  all: ["serviceability"] as const,
  check: (pincode: string) => [...serviceabilityKeys.all, "check", pincode] as const,
};

export const sellerKeys = {
  all: ["sellers"] as const,
  list: () => [...sellerKeys.all, "list"] as const,
};

export const adminKeys = {
  all: ["admin"] as const,
  overview: () => [...adminKeys.all, "overview"] as const,
};

export const notificationKeys = {
  all: ["notifications"] as const,
  list: () => [...notificationKeys.all, "list"] as const,
};
