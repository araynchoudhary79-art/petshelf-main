"use client";

import * as React from "react";
import Link from "next/link";
import { formatPaise } from "@petshelf/shared-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, ShoppingBag, Store, Tag, Trash2, X } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/storefront";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import {
  applyCoupon,
  removeCartItem,
  removeCoupon,
  updateCartItem,
  useCartQuery,
} from "@/lib/cart";
import { cartKeys } from "@/lib/query-keys";

export default function CartPage() {
  const queryClient = useQueryClient();
  const cartQuery = useCartQuery();
  const [couponInput, setCouponInput] = React.useState("");
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const [itemError, setItemError] = React.useState<string | null>(null);

  const syncCart = (data: unknown) => {
    queryClient.setQueryData(cartKeys.detail(), data);
  };

  const qtyMutation = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      updateCartItem(itemId, quantity),
    onSuccess: (data) => {
      setItemError(null);
      syncCart(data);
    },
    onError: (err) => {
      setItemError(err instanceof ApiClientError ? err.message : "Could not update quantity.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) => removeCartItem(itemId),
    onSuccess: (data) => {
      setItemError(null);
      syncCart(data);
    },
  });

  const applyCouponMutation = useMutation({
    mutationFn: (code: string) => applyCoupon(code),
    onSuccess: (data) => {
      setCouponError(null);
      setCouponInput("");
      syncCart(data);
    },
    onError: (err) => {
      setCouponError(err instanceof ApiClientError ? err.message : "Invalid coupon code.");
    },
  });

  const removeCouponMutation = useMutation({
    mutationFn: () => removeCoupon(),
    onSuccess: (data) => {
      setCouponError(null);
      syncCart(data);
    },
  });

  const cart = cartQuery.data;

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Your Cart</h1>
        <p className="mt-1 text-sm text-slate-600">
          Items are grouped by verified Jaipur seller for transparent shipping.
        </p>
      </div>

      {cartQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : cartQuery.isError ? (
        <ErrorState
          title="Could not load cart"
          description="Something went wrong while fetching your shopping cart."
          actionLabel="Retry"
          onAction={() => void cartQuery.refetch()}
        />
      ) : !cart || cart.sellerGroups.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" aria-hidden="true" />}
            title="Your cart is empty"
            description="Browse pet food, treats, litter, and toys from Jaipur sellers."
          />
          <div className="text-center">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white hover:bg-brand-800"
            >
              Browse storefront
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <div className="space-y-4">
            {itemError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
              >
                {itemError}
              </p>
            ) : null}

            {cart.sellerGroups.map((group) => (
              <Card key={group.sellerId}>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Store className="h-4 w-4 text-brand-700" aria-hidden="true" />
                    <span>{group.sellerName}</span>
                  </CardTitle>
                  <Badge variant={group.shippingPaise === 0 ? "success" : "neutral"} size="sm">
                    {group.shippingPaise === 0
                      ? "Free shipping"
                      : `Shipping ${formatPaise(group.shippingPaise)}`}
                  </Badge>
                </CardHeader>
                <CardContent className="divide-y divide-slate-100 pt-0">
                  {group.items.map((item) => {
                    const outOfStock = item.stockQuantity <= 0;
                    const lowStock = !outOfStock && item.stockQuantity <= 3;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <Link
                            href={`/products/${item.slug}`}
                            className="font-semibold text-slate-900 hover:text-brand-800 hover:underline"
                          >
                            {item.title}
                          </Link>
                          <p className="text-xs text-slate-600">{item.variantLabel}</p>
                          <p className="text-sm font-medium text-slate-900">
                            {formatPaise(item.unitPricePaise)} each
                          </p>
                          {outOfStock ? (
                            <Badge variant="danger" size="sm">
                              Out of stock
                            </Badge>
                          ) : lowStock ? (
                            <Badge variant="warning" size="sm">
                              Only {item.stockQuantity} left in stock
                            </Badge>
                          ) : null}
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.title}`}
                              disabled={qtyMutation.isPending || item.quantity <= 1}
                              onClick={() =>
                                qtyMutation.mutate({ itemId: item.id, quantity: item.quantity - 1 })
                              }
                              className="inline-flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-medium text-slate-900">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.title}`}
                              disabled={
                                qtyMutation.isPending || item.quantity >= item.stockQuantity
                              }
                              onClick={() =>
                                qtyMutation.mutate({ itemId: item.id, quantity: item.quantity + 1 })
                              }
                              className="inline-flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <span className="min-w-[72px] text-right text-sm font-bold text-slate-900">
                            {formatPaise(item.lineTotalPaise)}
                          </span>

                          <button
                            type="button"
                            aria-label={`Remove ${item.title}`}
                            onClick={() => removeMutation.mutate(item.id)}
                            className="rounded-lg p-2 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex justify-between pt-3 text-sm font-semibold text-slate-900">
                    <span>Seller subtotal</span>
                    <span>{formatPaise(group.subtotalPaise)}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="space-y-4 p-5">
            <h2 className="text-lg font-semibold text-slate-900">Order Summary</h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!couponInput.trim()) {
                  setCouponError("Enter a coupon code.");
                  return;
                }
                applyCouponMutation.mutate(couponInput.trim());
              }}
              className="flex items-end gap-2"
            >
              <Input
                label="Coupon code"
                placeholder="JAIPUR10"
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value);
                  if (couponError) setCouponError(null);
                }}
                {...(couponError ? { error: couponError } : {})}
              />
              <Button
                type="submit"
                variant="outline"
                isLoading={applyCouponMutation.isPending}
                className="shrink-0"
              >
                Apply
              </Button>
            </form>

            {cart.couponCode ? (
              <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  {cart.couponCode} applied
                </span>
                <button
                  type="button"
                  aria-label="Remove coupon"
                  onClick={() => removeCouponMutation.mutate()}
                  className="inline-flex items-center gap-1 font-medium text-green-900 hover:underline"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            ) : null}

            <dl className="space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-700">
                <dt>Subtotal</dt>
                <dd>{formatPaise(cart.subtotalPaise)}</dd>
              </div>
              {cart.discountPaise > 0 ? (
                <div className="flex justify-between text-green-800">
                  <dt>Discount ({cart.couponCode})</dt>
                  <dd>-{formatPaise(cart.discountPaise)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between text-slate-700">
                <dt>Shipping</dt>
                <dd>{cart.shippingPaise === 0 ? "Free" : formatPaise(cart.shippingPaise)}</dd>
              </div>
              <div className="flex justify-between text-slate-700">
                <dt>Estimated GST</dt>
                <dd>{formatPaise(cart.taxPaise)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <dt>Grand Total</dt>
                <dd>{formatPaise(cart.grandTotalPaise)}</dd>
              </div>
            </dl>

            {cart.hasStockIssue ? (
              <p
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              >
                Remove or adjust out-of-stock items before proceeding to checkout.
              </p>
            ) : null}

            <Link
              href={cart.hasStockIssue ? "#" : "/checkout"}
              aria-disabled={cart.hasStockIssue || undefined}
              className={`inline-flex h-11 w-full items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white transition-colors hover:bg-brand-800 ${
                cart.hasStockIssue ? "pointer-events-none opacity-50" : ""
              }`}
            >
              Proceed to Checkout
            </Link>
          </Card>

          <div
            aria-label="Cart checkout bar"
            className="fixed inset-x-0 bottom-16 z-30 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur md:hidden"
          >
            <div>
              <p className="text-base font-bold text-slate-900">
                {formatPaise(cart.grandTotalPaise)}
              </p>
              {cart.discountPaise > 0 ? (
                <p className="text-xs font-medium text-green-800">
                  Saved {formatPaise(cart.discountPaise)}
                </p>
              ) : (
                <p className="text-xs text-slate-500">Total incl. GST</p>
              )}
            </div>
            <Link
              href={cart.hasStockIssue ? "#" : "/checkout"}
              aria-disabled={cart.hasStockIssue || undefined}
              className={`inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800 ${
                cart.hasStockIssue ? "pointer-events-none opacity-50" : ""
              }`}
            >
              Checkout
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
