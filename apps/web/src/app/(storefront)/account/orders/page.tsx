"use client";

import Link from "next/link";
import { formatPaise } from "@petshelf/shared-types";
import { Package, Store } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/storefront";
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui";
import { useOrdersQuery, type SubOrderStatusType } from "@/lib/orders";

function statusBadgeVariant(status: SubOrderStatusType) {
  if (status === "DELIVERED") return "success";
  if (status === "CANCELLED") return "danger";
  if (status === "SHIPPED") return "info";
  return "brand";
}

export default function OrdersPage() {
  const query = useOrdersQuery();
  const orders = query.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track your Jaipur deliveries and view past purchases.
        </p>
      </div>

      {query.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load orders"
          description="Something went wrong while fetching your order history."
          actionLabel="Retry"
          onAction={() => void query.refetch()}
        />
      ) : orders.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title="No orders yet"
            description="Once you place an order, you can track delivery updates right here."
          />
          <div className="text-center">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white hover:bg-brand-800"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="text-base">{order.orderNumber}</CardTitle>
                  <p className="text-xs text-slate-500">
                    {new Date(order.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
                <span className="text-base font-bold text-slate-900">
                  {formatPaise(order.grandTotalPaise)}
                </span>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                {order.subOrders.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="space-y-0.5">
                      <p className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900">
                        <Store className="h-4 w-4 text-brand-700" aria-hidden="true" />
                        {sub.sellerName}
                      </p>
                      <p className="text-xs text-slate-600">
                        {sub.items.length} {sub.items.length === 1 ? "item" : "items"} ·{" "}
                        {formatPaise(sub.subtotalPaise)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant={statusBadgeVariant(sub.status)} size="sm">
                        {sub.status}
                      </Badge>
                      <Link
                        href={`/account/orders/${order.id}`}
                        className="text-xs font-semibold text-brand-800 hover:underline"
                      >
                        View Tracking
                      </Link>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
