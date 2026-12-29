import type { AddCartItemPayload, CartItem, CartSellerGroup, CartView } from "@/lib/cart";

export const VALID_COUPONS: Record<string, number> = {
  JAIPUR10: 0.1,
};

let cartItems: CartItem[] = [];
let activeCoupon: string | null = null;

export function resetMockCart(initialItems: CartItem[] = [], coupon: string | null = null): void {
  cartItems = initialItems.map((item) => ({ ...item }));
  activeCoupon = coupon;
}

export function buildMockCartView(): CartView {
  const groupMap = new Map<string, CartItem[]>();
  for (const item of cartItems) {
    const existing = groupMap.get(item.sellerId) ?? [];
    existing.push(item);
    groupMap.set(item.sellerId, existing);
  }

  const sellerGroups: CartSellerGroup[] = Array.from(groupMap.entries()).map(
    ([sellerId, items]) => {
      const subtotalPaise = items.reduce((sum, i) => sum + i.lineTotalPaise, 0);
      const shippingPaise = subtotalPaise >= 99900 ? 0 : 4000;
      return {
        sellerId,
        sellerName: items[0]?.sellerName ?? "Jaipur Seller",
        items,
        subtotalPaise,
        shippingPaise,
      };
    },
  );

  const subtotalPaise = sellerGroups.reduce((sum, g) => sum + g.subtotalPaise, 0);
  const shippingPaise = sellerGroups.reduce((sum, g) => sum + g.shippingPaise, 0);
  const discountRate = activeCoupon ? (VALID_COUPONS[activeCoupon] ?? 0) : 0;
  const discountPaise = Math.round(subtotalPaise * discountRate);
  const taxable = Math.max(0, subtotalPaise - discountPaise);
  const taxPaise = Math.round(taxable * 0.12);
  const grandTotalPaise = taxable + shippingPaise + taxPaise;
  const itemCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const hasStockIssue = cartItems.some((i) => i.stockQuantity <= 0 || i.quantity > i.stockQuantity);

  return {
    id: "33333333-3333-4333-8333-333333333333",
    couponCode: activeCoupon,
    itemCount,
    sellerGroups,
    subtotalPaise,
    discountPaise,
    shippingPaise,
    taxPaise,
    grandTotalPaise,
    hasStockIssue,
  };
}

export function addMockCartItem(payload: AddCartItemPayload): CartView | { error: string } {
  const existing = cartItems.find((i) => i.variantId === payload.variantId);
  const nextQty = (existing?.quantity ?? 0) + payload.quantity;
  if (nextQty > payload.stockQuantity) {
    return { error: `Only ${payload.stockQuantity} left in stock` };
  }
  if (existing) {
    existing.quantity = nextQty;
    existing.lineTotalPaise = existing.unitPricePaise * nextQty;
  } else {
    cartItems.push({
      id: `item-${payload.variantId}`,
      productId: payload.productId,
      variantId: payload.variantId,
      slug: payload.slug,
      title: payload.title,
      variantLabel: payload.variantLabel,
      sellerId: payload.sellerId,
      sellerName: payload.sellerName,
      unitPricePaise: payload.unitPricePaise,
      quantity: payload.quantity,
      stockQuantity: payload.stockQuantity,
      lineTotalPaise: payload.unitPricePaise * payload.quantity,
    });
  }
  return buildMockCartView();
}

export function updateMockCartItemQty(
  itemId: string,
  quantity: number,
): CartView | { error: string } {
  const item = cartItems.find((i) => i.id === itemId);
  if (!item) return { error: "Item not found" };
  if (quantity > item.stockQuantity) {
    return { error: `Only ${item.stockQuantity} left in stock` };
  }
  if (quantity <= 0) {
    cartItems = cartItems.filter((i) => i.id !== itemId);
  } else {
    item.quantity = quantity;
    item.lineTotalPaise = item.unitPricePaise * quantity;
  }
  return buildMockCartView();
}

export function removeMockCartItem(itemId: string): CartView {
  cartItems = cartItems.filter((i) => i.id !== itemId);
  return buildMockCartView();
}

export function applyMockCoupon(code: string): CartView | { error: string } {
  const normalized = code.trim().toUpperCase();
  if (!VALID_COUPONS[normalized]) {
    return { error: `Coupon "${normalized}" is invalid or expired.` };
  }
  activeCoupon = normalized;
  return buildMockCartView();
}

export function removeMockCoupon(): CartView {
  activeCoupon = null;
  return buildMockCartView();
}
