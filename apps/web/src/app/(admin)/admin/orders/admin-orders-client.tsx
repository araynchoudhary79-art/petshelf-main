"use client";

import { formatPaise } from "@petshelf/shared-types";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ADMIN_ORDER_STATUSES,
  fetchAdminOrders,
  type AdminOrderItem,
  type AdminOrderStatusFilter,
} from "./admin-orders-api";

function orderStatusBadgeClass(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-blue-100 text-blue-800";
    case "PARTIALLY_FULFILLED":
      return "bg-indigo-100 text-indigo-800";
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-800";
    case "CANCELLED":
    case "EXPIRED":
      return "bg-red-100 text-red-800";
    default:
      return "bg-neutral-100 text-neutral-700";
  }
}

export function AdminOrdersClient() {
  const [orders, setOrders] = useState<AdminOrderItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<AdminOrderStatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [sellerFilter, setSellerFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOrders({
        status: statusFilter,
        sellerId: sellerFilter,
        search,
        page,
        limit: 20,
      });
      setOrders(res.items);
      setTotalPages(Math.max(1, res.meta.totalPages));
      setTotalCount(res.meta.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load marketplace orders.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sellerFilter, search, page]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const availableCities = useMemo(() => {
    const names = new Set<string>(["Jaipur"]);
    for (const order of orders) {
      if (order.cityName) {
        names.add(order.cityName);
      }
    }
    return Array.from(names);
  }, [orders]);

  const visibleOrders = useMemo(() => {
    if (cityFilter === "ALL") {
      return orders;
    }
    return orders.filter((order) => order.cityName.toLowerCase() === cityFilter.toLowerCase());
  }, [orders, cityFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            Global Orders Console
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Inspect marketplace parent orders, vendor SubOrder splits, and fulfillment status.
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
      <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4">
        <div className="flex flex-wrap gap-1.5">
          {ADMIN_ORDER_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                statusFilter === status
                  ? "bg-neutral-900 text-white"
                  : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search Order # or SubOrder #..."
            aria-label="Search orders"
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <input
            type="text"
            value={sellerFilter}
            onChange={(e) => {
              setSellerFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by Seller ID (UUID)..."
            aria-label="Filter by seller ID"
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <select
            aria-label="Filter by city"
            value={cityFilter}
            onChange={(e) => {
              setCityFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="ALL">All Cities</option>
            {availableCities.map((city) => (
              <option key={city} value={city}>
                {city}
                {city.toLowerCase() === "jaipur" ? " (Launch City)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          Loading global orders...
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
      ) : visibleOrders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
          No marketplace orders match the selected filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Order #</th>
                <th className="px-3 py-2.5 font-semibold">SubOrders &amp; Sellers</th>
                <th className="px-3 py-2.5 font-semibold">City</th>
                <th className="px-3 py-2.5 font-semibold">Order Status</th>
                <th className="px-3 py-2.5 font-semibold">Total</th>
                <th className="px-3 py-2.5 font-semibold">Created</th>
                <th className="px-3 py-2.5 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {visibleOrders.map((order) => {
                const sellerNames = Array.from(new Set(order.subOrders.map((s) => s.sellerName)));
                const isJaipur = order.cityName.toLowerCase() === "jaipur";

                return (
                  <tr key={order.id} className="hover:bg-neutral-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-neutral-900">
                      {order.orderNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-neutral-900">
                        {order.subOrders.length} SubOrder(s)
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {sellerNames.join(", ") || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isJaipur
                            ? "bg-amber-100 text-amber-800"
                            : "bg-neutral-100 text-neutral-700"
                        }`}
                      >
                        {order.cityName}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${orderStatusBadgeClass(order.status)}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-neutral-900">
                      {formatPaise(BigInt(order.totalPaise))}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-500">
                      {new Date(order.createdAt).toLocaleDateString("en-IN")}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="rounded border border-neutral-300 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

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
      )}
    </div>
  );
}
