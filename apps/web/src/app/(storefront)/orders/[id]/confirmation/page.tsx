"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { formatPaise } from "@petshelf/shared-types";
import { CheckCircle2, MapPin, Store } from "lucide-react";
import { RequireAuth } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/storefront";
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { useOrderDetailQuery } from "@/lib/orders";

export default function OrderConfirmationPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";
  const query = useOrderDetailQuery(orderId);
  const order = query.data;

  return (
    <RequireAuth>
      <div className="mx-auto max-w-3xl space-y-6">
        {query.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : query.isError ? (
          query.error instanceof ApiClientError && query.error.status === 404 ? (
            <EmptyState
              title="Order not found"
              description="We could not locate this order confirmation."
            />
          ) : (
            <ErrorState
              title="Could not load order"
              description="Please try again."
              actionLabel="Retry"
              onAction={() => void query.refetch()}
            />
          )
        ) : !order ? (
          <EmptyState
            title="Order not found"
            description="We could not locate this order confirmation."
          />
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-2xl border border-green-200 bg-green-50 p-5 text-green-900">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-green-700" aria-hidden="true" />
              <div className="space-y-1">
                <h1 className="text-xl font-bold">Order Confirmed!</h1>
                <p className="text-sm">
                  Thank you for shopping with PetShelf Jaipur. Your order{" "}
                  <strong className="font-semibold">{order.orderNumber}</strong> has been placed.
                </p>
              </div>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MapPin className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  Delivery &amp; Payment Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                <p>{order.shippingAddress}</p>
                <p>
                  <span className="font-medium text-slate-900">Payment:</span> {order.paymentMethod}
                </p>
                <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatPaise(order.grandTotalPaise)}</span>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Per-Seller Sub-Orders</h2>
              {order.subOrders.map((sub) => (
                <Card key={sub.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <Store className="h-4 w-4 text-brand-700" aria-hidden="true" />
                      <span>{sub.sellerName}</span>
                      <span className="text-xs text-slate-500">({sub.subOrderNumber})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="brand" size="sm">
                        {sub.status}
                      </Badge>
                      <span className="text-sm font-semibold text-slate-900">
                        {formatPaise(sub.subtotalPaise)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href={`/account/orders/${order.id}`}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white hover:bg-brand-800"
              >
                Track Order
              </Link>
              <Link
                href="/"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Continue Shopping
              </Link>
            </div>
          </>
        )}
      </div>
    </RequireAuth>
  );
}
