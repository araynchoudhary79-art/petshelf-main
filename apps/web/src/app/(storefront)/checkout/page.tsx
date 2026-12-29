"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPaise } from "@petshelf/shared-types";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, MapPin, Store } from "lucide-react";
import { RequireAuth, useAuth } from "@/components/auth";
import { EmptyState } from "@/components/storefront";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui";
import { useAddressesQuery } from "@/lib/addresses";
import { ApiClientError } from "@/lib/api-client";
import { useCartQuery } from "@/lib/cart";
import {
  createCheckoutOrder,
  generateIdempotencyKey,
  verifyRazorpayPayment,
  type CheckoutOrderResponse,
} from "@/lib/checkout";
import { cartKeys, orderKeys } from "@/lib/query-keys";
import { loadRazorpayScript } from "@/lib/razorpay";
import { useServiceabilityQuery } from "@/lib/serviceability";

export default function CheckoutPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const addressesQuery = useAddressesQuery();
  const cartQuery = useCartQuery();

  const [selectedAddressId, setSelectedAddressId] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [stockConflict, setStockConflict] = React.useState<string | null>(null);
  const [paymentError, setPaymentError] = React.useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = React.useState<CheckoutOrderResponse | null>(null);
  const idempotencyKeyRef = React.useRef<string>(generateIdempotencyKey());

  const addresses = React.useMemo(() => addressesQuery.data ?? [], [addressesQuery.data]);
  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
  const activeAddress =
    addresses.find((a) => a.id === (selectedAddressId ?? defaultAddress?.id)) ?? null;
  const serviceability = useServiceabilityQuery(activeAddress?.pincode ?? null);
  const isUnserviceable =
    Boolean(activeAddress) && serviceability.isSuccess && !serviceability.data.serviceable;

  const cart = cartQuery.data;
  const canPlaceOrder =
    Boolean(activeAddress) &&
    !isUnserviceable &&
    Boolean(cart) &&
    !cart?.hasStockIssue &&
    (cart?.sellerGroups.length ?? 0) > 0 &&
    !isSubmitting;

  const openRazorpayModal = async (order: CheckoutOrderResponse) => {
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setPaymentError("Could not load Razorpay checkout SDK. Please retry.");
      setIsSubmitting(false);
      return;
    }

    const rzp = new window.Razorpay({
      key: order.razorpay.keyId,
      amount: order.razorpay.amountPaise,
      currency: order.razorpay.currency,
      name: "PetShelf",
      description: `Order ${order.orderNumber}`,
      order_id: order.razorpay.razorpayOrderId,
      prefill: {
        ...(user?.fullName ? { name: user.fullName } : {}),
        ...(user?.email ? { email: user.email } : {}),
        ...(user?.phone ? { contact: user.phone } : {}),
      },
      theme: { color: "#0f766e" },
      handler: (response) => {
        void verifyRazorpayPayment({
          orderId: order.orderId,
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        })
          .then(async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: cartKeys.all }),
              queryClient.invalidateQueries({ queryKey: orderKeys.all }),
            ]);
            router.push(`/orders/${order.orderId}/confirmation`);
          })
          .catch(() => {
            setPaymentError("Payment verification failed. Please retry.");
            setIsSubmitting(false);
          });
      },
      modal: {
        ondismiss: () => {
          setPaymentError(
            "Payment was cancelled before completion. You can retry payment anytime.",
          );
          setIsSubmitting(false);
        },
      },
    });

    rzp.on("payment.failed", (evt) => {
      setPaymentError(evt.error?.description ?? "Payment failed. Please retry.");
      setIsSubmitting(false);
    });
    rzp.open();
  };

  const handlePlaceOrder = async () => {
    if (!activeAddress || isSubmitting || isUnserviceable) return;
    setStockConflict(null);
    setPaymentError(null);
    setIsSubmitting(true);

    try {
      const order =
        pendingOrder ??
        (await createCheckoutOrder({
          addressId: activeAddress.id,
          idempotencyKey: idempotencyKeyRef.current,
        }));
      setPendingOrder(order);
      await openRazorpayModal(order);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setStockConflict(
          err.message || "Some items in your cart changed stock. Please review your cart.",
        );
        void queryClient.invalidateQueries({ queryKey: cartKeys.detail() });
        idempotencyKeyRef.current = generateIdempotencyKey();
      } else {
        setPaymentError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to start checkout. Please try again.",
        );
      }
      setIsSubmitting(false);
    }
  };

  return (
    <RequireAuth>
      <div className="space-y-6 pb-20 md:pb-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Checkout</h1>
          <p className="mt-1 text-sm text-slate-600">
            Select your Jaipur delivery address and complete payment via Razorpay.
          </p>
        </div>

        <div aria-live="polite" aria-atomic="true" className="space-y-3">
          {stockConflict ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <p>{stockConflict}</p>
              </div>
              <Link
                href="/cart"
                className="inline-flex h-9 items-center rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                Review Cart
              </Link>
            </div>
          ) : null}

          {paymentError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
            >
              <p>{paymentError}</p>
              {pendingOrder ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPaymentError(null);
                    setIsSubmitting(true);
                    void openRazorpayModal(pendingOrder);
                  }}
                >
                  Retry Payment
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <MapPin className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  Delivery Address
                </CardTitle>
                <Link
                  href="/account/addresses"
                  className="text-xs font-medium text-brand-800 hover:underline"
                >
                  Manage addresses
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {addressesQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : addresses.length === 0 ? (
                  <EmptyState
                    title="No saved delivery address"
                    description="Add a Jaipur address before placing your order."
                  />
                ) : (
                  addresses.map((address) => {
                    const isSelected = activeAddress?.id === address.id;
                    return (
                      <label
                        key={address.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                          isSelected
                            ? "border-brand-700 bg-brand-50/50"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <input
                          type="radio"
                          name="shippingAddress"
                          checked={isSelected}
                          onChange={() => setSelectedAddressId(address.id)}
                          className="mt-1 h-4 w-4 text-brand-700 focus:ring-brand-700"
                        />
                        <div className="space-y-0.5 text-sm text-slate-700">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{address.label}</span>
                            {address.isDefault ? (
                              <Badge variant="brand" size="sm">
                                Default
                              </Badge>
                            ) : null}
                          </div>
                          <p>
                            {address.recipientName} · {address.recipientPhone}
                          </p>
                          <p>
                            {address.line1}, PIN {address.pincode}
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}

                {isUnserviceable ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                  >
                    PIN {activeAddress?.pincode} is outside Jaipur launch delivery zones. Choose a
                    serviceable Jaipur address to continue.
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Per-Seller Order Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {cartQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : !cart || cart.sellerGroups.length === 0 ? (
                  <p className="text-sm text-slate-600">Your cart is empty.</p>
                ) : (
                  cart.sellerGroups.map((group) => (
                    <div key={group.sellerId} className="rounded-lg border border-slate-200 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <Store className="h-4 w-4 text-brand-700" aria-hidden="true" />
                          {group.sellerName}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {formatPaise(group.subtotalPaise)}
                        </span>
                      </div>
                      <ul className="space-y-1 text-xs text-slate-600">
                        {group.items.map((item) => (
                          <li key={item.id} className="flex justify-between gap-2">
                            <span>
                              {item.title} × {item.quantity}
                            </span>
                            <span>{formatPaise(item.lineTotalPaise)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="space-y-4 p-5">
            <h2 className="text-lg font-semibold text-slate-900">Payment Summary</h2>
            {cart ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-700">
                  <dt>Subtotal</dt>
                  <dd>{formatPaise(cart.subtotalPaise)}</dd>
                </div>
                {cart.discountPaise > 0 ? (
                  <div className="flex justify-between text-green-800">
                    <dt>Coupon Discount</dt>
                    <dd>-{formatPaise(cart.discountPaise)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-slate-700">
                  <dt>Shipping</dt>
                  <dd>{cart.shippingPaise === 0 ? "Free" : formatPaise(cart.shippingPaise)}</dd>
                </div>
                <div className="flex justify-between text-slate-700">
                  <dt>GST / Tax</dt>
                  <dd>{formatPaise(cart.taxPaise)}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <dt>Grand Total</dt>
                  <dd>{formatPaise(cart.grandTotalPaise)}</dd>
                </div>
              </dl>
            ) : null}

            <Button
              size="lg"
              className="w-full"
              isLoading={isSubmitting}
              disabled={!canPlaceOrder}
              onClick={() => void handlePlaceOrder()}
            >
              Place Order
            </Button>
          </Card>

          {cart ? (
            <div
              aria-label="Mobile checkout summary bar"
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
              <Button
                size="sm"
                isLoading={isSubmitting}
                disabled={!canPlaceOrder}
                onClick={() => void handlePlaceOrder()}
              >
                Place Order
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </RequireAuth>
  );
}
