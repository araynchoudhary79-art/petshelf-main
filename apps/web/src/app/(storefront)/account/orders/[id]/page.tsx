"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatPaise } from "@petshelf/shared-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Store, Truck } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  ReturnRequestModal,
  WriteReviewModal,
} from "@/components/storefront";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Modal,
  Skeleton,
} from "@/components/ui";
import { cancelSubOrder, useOrderDetailQuery, type SubOrderStatusType } from "@/lib/orders";
import { orderKeys } from "@/lib/query-keys";

const STEPS: SubOrderStatusType[] = ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"];

export default function OrderTrackingPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";
  const queryClient = useQueryClient();
  const query = useOrderDetailQuery(orderId);
  const [cancelTargetId, setCancelTargetId] = React.useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = React.useState<{
    productId: string;
    productTitle: string;
    subOrderId: string;
  } | null>(null);
  const [returnTarget, setReturnTarget] = React.useState<{
    subOrderId: string;
    sellerName: string;
  } | null>(null);
  const closeCancelModal = React.useCallback(() => setCancelTargetId(null), []);
  const closeReviewModal = React.useCallback(() => setReviewTarget(null), []);
  const closeReturnModal = React.useCallback(() => setReturnTarget(null), []);

  const cancelMutation = useMutation({
    mutationFn: (subOrderId: string) => cancelSubOrder(orderId, subOrderId),
    onSuccess: async (updated) => {
      queryClient.setQueryData(orderKeys.detail(orderId), updated);
      await queryClient.invalidateQueries({ queryKey: orderKeys.list() });
      setCancelTargetId(null);
    },
  });

  const order = query.data;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Orders
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {order ? `Order ${order.orderNumber}` : "Order Tracking"}
        </h1>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : query.isError ? (
        <ErrorState
          title="Could not load order tracking"
          description="Something went wrong while fetching tracking details."
          actionLabel="Retry"
          onAction={() => void query.refetch()}
        />
      ) : !order ? (
        <EmptyState title="Order not found" description="We could not locate this order." />
      ) : (
        <div className="space-y-4">
          {order.subOrders.map((sub) => {
            const isCancelled = sub.status === "CANCELLED";
            const currentIndex = STEPS.indexOf(sub.status);

            return (
              <Card key={sub.id}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Store className="h-4 w-4 text-brand-700" aria-hidden="true" />
                    <span>{sub.sellerName}</span>
                    <span className="text-xs font-normal text-slate-500">
                      ({sub.subOrderNumber})
                    </span>
                  </CardTitle>
                  <Badge
                    variant={
                      sub.status === "DELIVERED" ? "success" : isCancelled ? "danger" : "brand"
                    }
                  >
                    {sub.status}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ol
                    aria-label={`Tracking timeline for ${sub.sellerName}`}
                    className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                  >
                    {(isCancelled ? ["CONFIRMED", "CANCELLED"] : STEPS).map((step, idx) => {
                      const event = sub.timeline.find((t) => t.status === step);
                      const reached = isCancelled ? true : idx <= currentIndex;
                      return (
                        <li
                          key={step}
                          className={`rounded-lg border p-2.5 text-xs ${
                            reached
                              ? step === "CANCELLED"
                                ? "border-red-300 bg-red-50 text-red-900"
                                : "border-brand-300 bg-brand-50 text-brand-900"
                              : "border-slate-200 bg-slate-50 text-slate-500"
                          }`}
                        >
                          <p className="font-semibold">{step}</p>
                          {event ? (
                            <p className="mt-0.5 text-[11px]">
                              {new Date(event.timestamp).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                              })}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>

                  {sub.courierName || sub.awbNumber ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                      <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Courier: <strong>{sub.courierName ?? "Local Partner"}</strong>
                      </span>
                      {sub.awbNumber ? (
                        <span>
                          · AWB: <strong>{sub.awbNumber}</strong>
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <ul className="divide-y divide-slate-100 text-sm">
                    {sub.items.map((item) => (
                      <li key={item.id} className="flex justify-between py-2">
                        <span>
                          {item.title} × {item.quantity}
                        </span>
                        <span className="font-medium text-slate-900">
                          {formatPaise(item.lineTotalPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {sub.canCancel ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-700 hover:bg-red-50"
                        onClick={() => setCancelTargetId(sub.id)}
                      >
                        Cancel Sub-Order
                      </Button>
                    ) : null}
                    {sub.status === "DELIVERED" ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const firstItem = sub.items[0];
                            if (!firstItem) return;
                            setReviewTarget({
                              productId: firstItem.productId,
                              productTitle: firstItem.title,
                              subOrderId: sub.id,
                            });
                          }}
                        >
                          Write Review
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setReturnTarget({ subOrderId: sub.id, sellerName: sub.sellerName })
                          }
                        >
                          Request Return
                        </Button>
                      </>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(cancelTargetId)}
        onClose={closeCancelModal}
        title="Cancel sub-order?"
        description="This will cancel items from this seller only."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTargetId(null)}>
              Keep Order
            </Button>
            <Button
              variant="danger"
              isLoading={cancelMutation.isPending}
              onClick={() => {
                if (cancelTargetId) cancelMutation.mutate(cancelTargetId);
              }}
            >
              Confirm Cancel
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          Other sellers in this order will continue processing normally.
        </p>
      </Modal>

      <WriteReviewModal
        open={Boolean(reviewTarget)}
        onClose={closeReviewModal}
        productId={reviewTarget?.productId ?? ""}
        productTitle={reviewTarget?.productTitle ?? ""}
        orderId={orderId}
        subOrderId={reviewTarget?.subOrderId ?? ""}
      />

      <ReturnRequestModal
        open={Boolean(returnTarget)}
        onClose={closeReturnModal}
        orderId={orderId}
        subOrderId={returnTarget?.subOrderId ?? ""}
        sellerName={returnTarget?.sellerName ?? ""}
      />
    </div>
  );
}
