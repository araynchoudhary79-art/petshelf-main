import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { cartKeys } from "./query-keys";

export const CartItemSchema = z.object({
  id: z.string(),
  productId: z.string(),
  variantId: z.string(),
  slug: z.string(),
  title: z.string(),
  variantLabel: z.string(),
  sellerId: z.string(),
  sellerName: z.string(),
  unitPricePaise: z.number(),
  quantity: z.number(),
  stockQuantity: z.number(),
  lineTotalPaise: z.number(),
});

export type CartItem = z.infer<typeof CartItemSchema>;

export const CartSellerGroupSchema = z.object({
  sellerId: z.string(),
  sellerName: z.string(),
  items: z.array(CartItemSchema),
  subtotalPaise: z.number(),
  shippingPaise: z.number(),
});

export type CartSellerGroup = z.infer<typeof CartSellerGroupSchema>;

export const CartViewSchema = z.object({
  id: z.string(),
  couponCode: z.string().nullable(),
  itemCount: z.number(),
  sellerGroups: z.array(CartSellerGroupSchema),
  subtotalPaise: z.number(),
  discountPaise: z.number(),
  shippingPaise: z.number(),
  taxPaise: z.number(),
  grandTotalPaise: z.number(),
  hasStockIssue: z.boolean(),
});

export type CartView = z.infer<typeof CartViewSchema>;

export interface AddCartItemPayload {
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  variantLabel: string;
  sellerId: string;
  sellerName: string;
  unitPricePaise: number;
  stockQuantity: number;
  quantity: number;
}

export function getCart(signal?: AbortSignal): Promise<CartView> {
  return apiClient.get<CartView>("/api/v1/cart", {
    schema: CartViewSchema,
    ...(signal ? { signal } : {}),
  });
}

export function addCartItem(payload: AddCartItemPayload): Promise<CartView> {
  return apiClient.post<CartView>("/api/v1/cart/items", payload, {
    schema: CartViewSchema,
  });
}

export function updateCartItem(itemId: string, quantity: number): Promise<CartView> {
  return apiClient.patch<CartView>(
    `/api/v1/cart/items/${encodeURIComponent(itemId)}`,
    { quantity },
    { schema: CartViewSchema },
  );
}

export function removeCartItem(itemId: string): Promise<CartView> {
  return apiClient.delete<CartView>(`/api/v1/cart/items/${encodeURIComponent(itemId)}`, {
    schema: CartViewSchema,
  });
}

export function applyCoupon(code: string): Promise<CartView> {
  return apiClient.post<CartView>("/api/v1/cart/coupon", { code }, { schema: CartViewSchema });
}

export function removeCoupon(): Promise<CartView> {
  return apiClient.delete<CartView>("/api/v1/cart/coupon", { schema: CartViewSchema });
}

export function useCartQuery(enabled = true) {
  return useQuery({
    queryKey: cartKeys.detail(),
    queryFn: ({ signal }) => getCart(signal),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}
