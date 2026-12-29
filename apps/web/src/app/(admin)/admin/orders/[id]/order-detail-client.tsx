"use client";

import { formatPaise } from "@petshelf/shared-types";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AdminOrderDetailApiError,
  fetchAdminOrderDetail,
  fetchOrderLedgerEntries,
  type AdminOrderDetail,
  type AdminOrderSubOrderDetail,
  type AdminRefundResult,
  type LedgerEntryItem,
} from "./order-detail-api";
import { computeLedgerBalance, isSubOrderRefundable } from "./order-detail-validation";
import { RefundModal } from "./refund-modal";

function statusBadgeClass(status: string): string {
  switch (status) {
    case "CONFIRMED":
    case "CAPTURED":
      return "bg-blue-100 text-blue-800";
    case "COMPLETED":
    case "DELIVERED":
      return "bg-emerald-100 text-emerald-800";
    case "PARTIALLY_FULFILLED":
    case "PARTIALLY_REFUNDED":
    case "PACKED":
    case "SHIPPED":
      return "bg-amber-100 text-amber-800";
    case "CANCELLED":
    case "EXPIRED":
    case "REFUNDED":
    case "FAILED":
      return "bg-red-100 text-red-800";
    default:
      return "bg-neutral-100 text-neutral-700";
  }
}

export function OrderDetailClient() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryItem[]>([]);
  const [ledgerUnavailable, setLedgerUnavailable] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [refundTarget, setRefundTarget] = useState<{
    subOrder: AdminOrderSubOrderDetail;
    remainingPaise: bigint;
  } | null>(null);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorStatus(null);
    setErrorMessage(null);
    try {
      const [detailRes, ledgerRes] = await Promise.all([
        fetchAdminOrderDetail(orderId),
        fetchOrderLedgerEntries(orderId),
      ]);
      setOrder(detailRes);
      setLedgerEntries(ledgerRes.entries);
      setLedgerUnavailable(ledgerRes.endpointUnavailable);
    } catch (err) {
      setOrder(null);
      if (err instanceof AdminOrderDetailApiError) {
        setErrorStatus(err.status);
        setErrorMessage(err.message);
      } else {
        setErrorMessage(err instanceof Error ? err.message : "Failed to load order details.");
      }
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const ledgerBalance = useMemo(() => computeLedgerBalance(ledgerEntries), [ledgerEntries]);

  const handleRefundCompleted = (result: AdminRefundResult) => {
    setRefundTarget(null);
    setRefundNotice(
      `Refund ${result.gatewayRefundId} succeeded (${formatPaise(BigInt(result.refundAmountPaise))}). Payment status: ${result.paymentStatus}.`,
    );
    setOrder((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ...(prev.payment
          ? { payment: { ...prev.payment, status: result.paymentStatus } }
          : { payment: { status: result.paymentStatus } }),
        subOrders: prev.subOrders.map((so) => {
          if (so.id !== result.subOrderId) return so;
          const prevRefunded = BigInt(so.refundedPaise ?? "0");
          const added = BigInt(result.refundAmountPaise);
          return {
            ...so,
            status: result.status,
            refundedPaise: (prevRefunded + added).toString(),
          };
        }),
      };
    });
    void fetchOrderLedgerEntries(orderId)
      .then((res) => {
        setLedgerEntries(res.entries);
        setLedgerUnavailable(res.endpointUnavailable);
      })
      .catch(() => {
        // Keep current ledger view if refresh fails.
      });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav aria-label="Breadcrumb" className="text-xs text-neutral-500">
            <Link href="/admin/orders" className="hover:underline">
              Global Orders
            </Link>{" "}
            / <span className="text-neutral-800">{order?.orderNumber ?? orderId}</span>
          </nav>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900">
            Order Detail &amp; Ledger
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Refresh
        </button>
      </div>

      {refundNotice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {refundNotice}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          Loading order details and ledger...
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700"
        >
          <div>
            <strong>
              {errorStatus === 401
                ? "Authentication Required (401):"
                : errorStatus === 403
                  ? "Access Denied (403):"
                  : errorStatus === 404
                    ? "Order Not Found (404):"
                    : "Error Loading Order:"}
            </strong>{" "}
            {errorMessage}
          </div>
          {errorStatus === 404 ? (
            <Link
              href="/admin/orders"
              className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
            >
              Back to Orders
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
            >
              Retry
            </button>
          )}
        </div>
      ) : order ? (
        <>
          {order.hydratedFromList ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              Loaded via paginated <code>GET /admin/orders</code> fallback (dedicated{" "}
              <code>GET /admin/orders/:id</code> detail endpoint not yet mounted on API).
            </div>
          ) : null}

          {/* Parent Order & Payment Summary */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-lg border border-neutral-200 bg-white p-4 lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-mono text-base font-semibold text-neutral-900">
                    {order.orderNumber}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Placed {new Date(order.createdAt).toLocaleString("en-IN")} •{" "}
                    <span
                      className={
                        order.cityName.toLowerCase() === "jaipur"
                          ? "font-medium text-amber-800"
                          : ""
                      }
                    >
                      {order.cityName}
                    </span>
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(order.status)}`}
                >
                  {order.status}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-neutral-100 pt-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-neutral-500">Subtotal</span>
                  <div className="font-semibold text-neutral-900">
                    {formatPaise(BigInt(order.subtotalPaise))}
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Delivery</span>
                  <div className="font-semibold text-neutral-900">
                    {formatPaise(BigInt(order.deliveryFeePaise))}
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Discount</span>
                  <div className="font-semibold text-neutral-900">
                    -{formatPaise(BigInt(order.discountPaise))}
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Total Paid</span>
                  <div className="text-sm font-bold text-neutral-900">
                    {formatPaise(BigInt(order.totalPaise))}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-lg border border-neutral-200 bg-white p-4 text-xs">
              <h2 className="mb-2 text-sm font-semibold text-neutral-900">
                Payment &amp; Customer
              </h2>
              <div className="space-y-1.5 text-neutral-700">
                <div>
                  <span className="text-neutral-500">Payment Status:</span>{" "}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(order.payment?.status ?? "PENDING")}`}
                  >
                    {order.payment?.status ?? "PENDING"}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500">Razorpay ID:</span>{" "}
                  <span className="font-mono">{order.payment?.razorpayPaymentId ?? "—"}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Customer:</span>{" "}
                  {order.customer?.name ?? order.userId}
                </div>
                <div>
                  <span className="text-neutral-500">Delivery:</span>{" "}
                  {order.customer?.addressLine ?? order.cityName}
                  {order.customer?.pincode ? ` — ${order.customer.pincode}` : ""}
                </div>
              </div>
            </section>
          </div>

          {/* Per-Seller SubOrder Cards */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-neutral-900">
              Vendor SubOrders ({order.subOrders.length})
            </h2>
            {order.subOrders.map((so) => {
              const gross = BigInt(so.subtotalPaise) + BigInt(so.deliveryFeePaise);
              const refunded = BigInt(so.refundedPaise ?? "0");
              const remaining = gross > refunded ? gross - refunded : 0n;
              const canRefund = isSubOrderRefundable(so.status, remaining);

              return (
                <div key={so.id} className="rounded-lg border border-neutral-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-neutral-900">
                          {so.subOrderNumber}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(so.status)}`}
                        >
                          {so.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-500">
                        Seller: {so.sellerName}
                        {so.courierName ? ` • ${so.courierName}` : ""}
                        {so.trackingNumber ? ` (${so.trackingNumber})` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div>
                        <span className="text-neutral-500">Refunded:</span>{" "}
                        <span className="font-medium text-neutral-900">
                          {formatPaise(refunded)}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500">Remaining:</span>{" "}
                        <span className="font-semibold text-neutral-900">
                          {formatPaise(remaining)}
                        </span>
                      </div>
                      {canRefund ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRefundTarget({ subOrder: so, remainingPaise: remaining })
                          }
                          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                        >
                          Initiate Refund
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {so.items && so.items.length > 0 ? (
                    <div className="mt-3 divide-y divide-neutral-100 rounded border border-neutral-100">
                      {so.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <span>
                            {item.productTitle} — {item.variantName} (SKU {item.sku}) ×{" "}
                            {item.quantity}
                          </span>
                          <span className="font-medium">
                            {formatPaise(BigInt(item.lineTotalPaise))}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>

          {/* Double-Entry Ledger Viewer */}
          <section className="rounded-lg border border-neutral-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Double-Entry Ledger</h2>
                <p className="text-xs text-neutral-500">
                  Immutable BigInt-balanced accounting entries for this order.
                </p>
              </div>
              {ledgerEntries.length > 0 ? (
                <span
                  data-testid="ledger-balance-badge"
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    ledgerBalance.balanced
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {ledgerBalance.balanced
                    ? `Balanced (${formatPaise(ledgerBalance.totalDebitsPaise)})`
                    : `Imbalanced (Δ ${formatPaise(ledgerBalance.differencePaise)})`}
                </span>
              ) : null}
            </div>

            {ledgerUnavailable ? (
              <p className="p-6 text-center text-xs text-neutral-500">
                Ledger read endpoint (<code>GET /api/v1/admin/orders/:id/ledger</code>) is not yet
                mounted on the API server. Once available, immutable entries will render here
                automatically.
              </p>
            ) : ledgerEntries.length === 0 ? (
              <p className="p-6 text-center text-xs text-neutral-500">
                No ledger entries recorded for this order yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                  <thead className="bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                      <th className="px-4 py-2.5 font-semibold">Account Type</th>
                      <th className="px-4 py-2.5 font-semibold">Description</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Debit</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Credit</th>
                      <th className="px-4 py-2.5 font-semibold">Group Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {ledgerEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-4 py-2.5 text-neutral-500">
                          {new Date(entry.createdAt).toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-medium text-neutral-800">
                          {entry.accountType}
                        </td>
                        <td className="px-4 py-2.5 text-neutral-700">{entry.description}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-neutral-900">
                          {entry.direction === "DEBIT"
                            ? formatPaise(BigInt(entry.amountPaise))
                            : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-neutral-900">
                          {entry.direction === "CREDIT"
                            ? formatPaise(BigInt(entry.amountPaise))
                            : "—"}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-500">
                          {entry.transactionGroupId.slice(0, 8)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-neutral-50 font-semibold text-neutral-900">
                    <tr>
                      <td colSpan={3} className="px-4 py-2.5 text-right">
                        Totals
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatPaise(ledgerBalance.totalDebitsPaise)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatPaise(ledgerBalance.totalCreditsPaise)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {refundTarget ? (
        <RefundModal
          subOrder={refundTarget.subOrder}
          remainingRefundablePaise={refundTarget.remainingPaise}
          onClose={() => setRefundTarget(null)}
          onRefunded={handleRefundCompleted}
        />
      ) : null}
    </div>
  );
}
