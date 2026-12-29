import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { reviewKeys, wishlistKeys } from "./query-keys";

export const ProductReviewSchema = z.object({
  id: z.string(),
  authorName: z.string(),
  rating: z.number(),
  comment: z.string(),
  verifiedPurchase: z.boolean(),
  createdAt: z.string(),
});

export type ProductReview = z.infer<typeof ProductReviewSchema>;

export function listProductReviews(
  productId: string,
  signal?: AbortSignal,
): Promise<ProductReview[]> {
  return apiClient.get<ProductReview[]>(
    `/api/v1/products/${encodeURIComponent(productId)}/reviews`,
    {
      schema: z.array(ProductReviewSchema),
      skipAuthRefresh: true,
      ...(signal ? { signal } : {}),
    },
  );
}

export function useProductReviewsQuery(productId: string) {
  return useQuery({
    queryKey: reviewKeys.byProduct(productId),
    queryFn: ({ signal }) => listProductReviews(productId, signal),
    enabled: productId.length > 0,
    staleTime: 60_000,
  });
}

export const WishlistItemSchema = z.object({
  id: z.string(),
  productId: z.string(),
  slug: z.string(),
  title: z.string(),
  brandName: z.string(),
  sellerName: z.string().optional(),
  imageUrl: z.string().nullable().optional(),
  pricePaise: z.number(),
  mrpPaise: z.number().optional(),
  rating: z.number(),
  reviewCount: z.number().optional(),
  inStock: z.boolean().optional(),
});

export type WishlistItem = z.infer<typeof WishlistItemSchema>;

export function listWishlistItems(signal?: AbortSignal): Promise<WishlistItem[]> {
  return apiClient.get<WishlistItem[]>("/api/v1/wishlist", {
    schema: z.array(WishlistItemSchema),
    ...(signal ? { signal } : {}),
  });
}

export function useWishlistQuery() {
  return useQuery({
    queryKey: wishlistKeys.list(),
    queryFn: ({ signal }) => listWishlistItems(signal),
  });
}

export function addWishlistItem(productId: string): Promise<{ productId: string }> {
  return apiClient.post<{ productId: string }>("/api/v1/wishlist", { productId });
}

export function removeWishlistItem(
  productId: string,
): Promise<{ deleted: boolean; productId: string }> {
  return apiClient.delete<{ deleted: boolean; productId: string }>(
    `/api/v1/wishlist/${encodeURIComponent(productId)}`,
  );
}

export const SubmitReviewSchema = z.object({
  rating: z.number().int().min(1, "Select a rating between 1 and 5").max(5),
  title: z.string().trim().max(120).optional(),
  comment: z
    .string()
    .trim()
    .min(10, "Please write at least 10 characters")
    .max(1000, "Review must be under 1000 characters"),
});

export type SubmitReviewInput = z.infer<typeof SubmitReviewSchema>;

export function submitProductReview(params: {
  productId: string;
  orderId: string;
  subOrderId: string;
  rating: number;
  title?: string;
  comment: string;
}): Promise<{ id: string; productId: string }> {
  return apiClient.post<{ id: string; productId: string }>(
    `/api/v1/products/${encodeURIComponent(params.productId)}/reviews`,
    {
      orderId: params.orderId,
      subOrderId: params.subOrderId,
      rating: params.rating,
      ...(params.title ? { title: params.title } : {}),
      comment: params.comment,
    },
  );
}

export interface CategoryReturnPolicy {
  windowLabel: string;
  details: string;
}

export function getReturnPolicyByCategory(category: string): CategoryReturnPolicy {
  switch (category.toLowerCase()) {
    case "food":
    case "treats":
      return {
        windowLabel: "7-day return (unopened & sealed)",
        details:
          "Unopened, sealed pet food and treat packs can be returned within 7 days of delivery. Opened or perishable packs are non-returnable for safety reasons.",
      };
    case "grooming":
      return {
        windowLabel: "7-day return (unused)",
        details:
          "Unused grooming products with intact seals are eligible for return within 7 days of delivery.",
      };
    default:
      return {
        windowLabel: "10-day easy return",
        details:
          "Eligible toys, litter, and accessories can be returned unused in original packaging within 10 days of delivery.",
      };
  }
}
