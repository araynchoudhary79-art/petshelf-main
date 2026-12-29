"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useCallback, useEffect, useState } from "react";
import {
  fetchSellerSubOrderDetail,
  fetchSellerSubOrders,
  type SellerSubOrderDetail,
  type SellerSubOrderSummary,
} from "./orders-api";
import {
  ORDER_INBOX_TABS,
  canOpenPackShipModal,
  type OrderInboxTab,
  type SubOrderStatus,
} from "./orders-validation";
import { PackShipModal } from "./pack-ship-modal";

function statusBadgeClass(status: SubOrderStatus): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-blue-100 text-blue-800";
    case "PACKED":
      return "bg-amber-100 text-amber-800";
    case "SHIPPED":
    case "OUT_FOR_DELIVERY":
      return "bg-indigo-100 text-indigo-800";
    case "DELIVERED":
      return "bg-emerald-100 text-emerald-800";
    case "CANCELLED":
    case "REFUNDED":
    case "RETURNED":
      return "bg-red-100 text-red-800";
    default:
      return "bg-neutral-100 text-neutral-700";
  }
}

export function OrdersClient() {
  const [items, setItems] = useState<SellerSubOrderSummary[]>([]);
  const [statusTab, setStatusTab] = useState<OrderInboxTab>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<SellerSubOrderDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [packShipTarget, setPackShipTarget] = useState<{
    subOrder: SellerSubOrderSummary;
    hasConsumableItems: boolean;
  } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSellerSubOrders({
        status: statusTab,
        q: search,
        page,
        limit: 20,
      });
      setItems(res.items);
      setTotalPages(res.meta.totalPages);
      setTotalCount(res.meta.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load seller orders.");
    } finally {
      setLoading(false);
    }
  }, [statusTab, search, page]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleInspectOrder = async (summary: SellerSubOrderSummary) => {
    setLoadingDetailId(summary.id);
    setDetailError(null);
    try {
      const detail = await fetchSellerSubOrderDetail(summary.id);
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Failed to load sub-order details.");
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handleOpenPackShip = async (summary: SellerSubOrderSummary) => {
    let hasConsumable = false;
    try {
      const detail =
        selectedDetail?.id === summary.id
          ? selectedDetail
          : await fetchSellerSubOrderDetail(summary.id);
      setSelectedDetail(detail);
      hasConsumable = detail.items.some((item) => Boolean(item.isConsumable));
    } catch {
      hasConsumable = false;
    }
    setPackShipTarget({ subOrder: summary, hasConsumableItems: hasConsumable });
  };

  const handleOrderUpdated = (updated: SellerSubOrderDetail) => {
    setItems((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
    setSelectedDetail(updated);
    setPackShipTarget(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Order Inbox</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage incoming Jaipur SubOrders, pack items, and record AWB tracking details.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-3">
        <div className="flex flex-wrap gap-1.5">
          {ORDER_INBOX_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusTab(tab);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                statusTab === tab
                  ? "bg-neutral-900 text-white"
                  : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search SubOrder, Order #, or PIN..."
          aria-label="Search seller orders"
          className="w-full max-w-xs rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
        />
      </div>

      {detailError ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
        >
          {detailError}
        </div>
      ) : null}

      {/* Main Content */}
      {loading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          Loading seller orders...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
          No sub-orders match the current filter.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white lg:col-span-7">
            <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">SubOrder</th>
                  <th className="px-3 py-2.5 font-semibold">Destination</th>
                  <th className="px-3 py-2.5 font-semibold">Net Payout</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {items.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      selectedDetail?.id === row.id ? "bg-neutral-50" : "hover:bg-neutral-50"
                    }
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-semibold text-neutral-900">
                        {row.subOrderNumber}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {row.orderNumber} • {row.itemCount} item(s)
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-neutral-700">
                      <div>{row.destinationCity ?? "Jaipur"}</div>
                      <div className="text-[11px] text-neutral-500">
                        PIN {row.destinationPincode ?? "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-neutral-900">
                      <div>{formatPaise(row.sellerNetPaise)}</div>
                      <div className="text-[11px] text-neutral-500">
                        Gross {formatPaise(row.subtotalPaise)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={loadingDetailId === row.id}
                          onClick={() => void handleInspectOrder(row)}
                          className="rounded border border-neutral-300 px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          {loadingDetailId === row.id ? "..." : "Details"}
                        </button>
                        {canOpenPackShipModal(row.status) ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenPackShip(row)}
                            className="rounded bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-neutral-800"
                          >
                            {row.status === "CONFIRMED" ? "Pack" : "Ship"}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-neutral-200 px-3 py-2 text-xs text-neutral-600">
              <span>
                Page {page} of {totalPages} ({totalCount} total)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-neutral-300 px-2.5 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-neutral-300 px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Detail Slide-Over / Panel */}
          <div className="rounded-lg border border-neutral-200 bg-white p-4 lg:col-span-5">
            {!selectedDetail ? (
              <p className="py-12 text-center text-xs text-neutral-500">
                Select a sub-order to inspect line items, SKU quantities, and shipping details.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between border-b border-neutral-100 pb-3">
                  <div>
                    <h2 className="font-mono text-sm font-semibold text-neutral-900">
                      {selectedDetail.subOrderNumber}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Recipient: {selectedDetail.recipientName ?? "Customer"} •{" "}
                      {selectedDetail.destinationCity ?? "Jaipur"}{" "}
                      {selectedDetail.destinationPincode ?? ""}
                    </p>
                  </div>
                  {canOpenPackShipModal(selectedDetail.status) ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenPackShip(selectedDetail)}
                      className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                    >
                      {selectedDetail.status === "CONFIRMED" ? "Mark Packed" : "Ship Order"}
                    </button>
                  ) : null}
                </div>

                {selectedDetail.courierName || selectedDetail.trackingNumber ? (
                  <div className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                    <strong>Courier:</strong> {selectedDetail.courierName ?? "—"} •{" "}
                    <strong>AWB:</strong> {selectedDetail.trackingNumber ?? "—"}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase text-neutral-500">Line Items</h3>
                  {selectedDetail.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded border border-neutral-100 p-2.5 text-xs"
                    >
                      <div>
                        <div className="font-medium text-neutral-900">
                          {item.productTitle}
                          {item.isConsumable ? (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              Consumable
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {item.variantName} • SKU {item.sku} • Qty {item.quantity}
                        </div>
                      </div>
                      <div className="font-semibold text-neutral-900">
                        {formatPaise(item.lineTotalPaise)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 border-t border-neutral-100 pt-3 text-xs">
                  <div className="flex justify-between text-neutral-600">
                    <span>Subtotal</span>
                    <span>{formatPaise(selectedDetail.subtotalPaise)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Platform Commission</span>
                    <span>-{formatPaise(selectedDetail.commissionPaise)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-neutral-900">
                    <span>Seller Net</span>
                    <span>{formatPaise(selectedDetail.sellerNetPaise)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {packShipTarget ? (
        <PackShipModal
          subOrder={packShipTarget.subOrder}
          hasConsumableItems={packShipTarget.hasConsumableItems}
          onClose={() => setPackShipTarget(null)}
          onUpdated={handleOrderUpdated}
        />
      ) : null}
    </div>
  );
}
