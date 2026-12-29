"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  computeShareBps,
  fetchAdminDashboardData,
  formatBpsPercent,
  formatPaiseString,
  type AdminDashboardData,
} from "./analytics-api";

function formatOrderStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function isJaipurCity(cityName: string): boolean {
  return cityName.trim().toLowerCase() === "jaipur";
}

function SkeletonCards() {
  return (
    <section aria-label="Loading metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-lg border border-neutral-200 bg-white p-4"
        >
          <div className="h-3 w-28 rounded bg-neutral-200" />
          <div className="mt-3 h-7 w-24 rounded bg-neutral-200" />
          <div className="mt-3 h-3 w-36 rounded bg-neutral-100" />
        </div>
      ))}
    </section>
  );
}

export function AdminOverviewClient() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminDashboardData();
      setData(result);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load admin analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const overview = data?.overview ?? null;
  const analytics = data?.analytics ?? null;
  const breakdown = data?.breakdown ?? null;

  const orderStatusEntries = analytics
    ? Object.entries(analytics.ordersByStatus).sort((a, b) => b[1] - a[1])
    : [];
  const totalStatusCount = orderStatusEntries.reduce((sum, [, count]) => sum + count, 0);

  const kpiCards = overview
    ? [
        {
          label: "Total GMV",
          value: formatPaiseString(overview.totalGmvPaise),
          subtext: analytics
            ? `Commission: ${formatPaiseString(analytics.commissionPaise)}`
            : "Captured & active orders",
          href: "/admin/orders",
          cta: "View Orders",
          highlight: false,
        },
        {
          label: "Total Orders",
          value: String(overview.totalOrders),
          subtext: analytics
            ? `Return rate: ${formatBpsPercent(analytics.returnRateBps)}`
            : "All marketplace orders",
          href: "/admin/orders",
          cta: "Manage Orders",
          highlight: false,
        },
        {
          label: "Active Jaipur Sellers",
          value: String(overview.activeSellers),
          subtext: `${overview.totalUsers} registered users`,
          href: "/admin/sellers",
          cta: "Manage Sellers",
          highlight: false,
        },
        {
          label: "Pending KYC Queue",
          value: String(overview.pendingKycSellers),
          subtext: "Awaiting document verification",
          href: "/admin/sellers/kyc",
          cta: "Open KYC Queue",
          highlight: overview.pendingKycSellers > 0,
        },
        {
          label: "Pending Product Moderation",
          value: String(overview.pendingModerationProducts),
          subtext: "Products awaiting approval",
          href: "/admin/moderation",
          cta: "Open Moderation",
          highlight: overview.pendingModerationProducts > 0,
        },
        {
          label: "Pending Returns",
          value: String(overview.pendingReturns),
          subtext: "Open return / dispute requests",
          href: "/admin/returns",
          cta: "Review Returns",
          highlight: overview.pendingReturns > 0,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin Overview &amp; Analytics</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Live marketplace GMV, Jaipur launch city performance, order statuses, and operational
            queues.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadDashboard()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDashboard()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <SkeletonCards />
      ) : overview ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className={`rounded-lg border p-4 ${
                card.highlight ? "border-amber-300 bg-amber-50/40" : "border-neutral-200 bg-white"
              }`}
            >
              <div className="text-xs font-medium text-neutral-500">{card.label}</div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-neutral-600">{card.subtext}</div>
              <Link
                href={card.href}
                className="mt-3 inline-block text-xs font-medium text-neutral-900 underline"
              >
                {card.cta}
              </Link>
            </div>
          ))}
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">
                City-Wise Sales Breakdown
              </h2>
              <p className="text-xs text-neutral-500">
                Captured order GMV share by operating city.
              </p>
            </div>
            <Link href="/admin/cities" className="text-xs font-medium text-neutral-700 underline">
              Manage Cities
            </Link>
          </div>

          {loading && !analytics ? (
            <div className="mt-4 space-y-2">
              <div className="h-8 animate-pulse rounded bg-neutral-100" />
              <div className="h-8 animate-pulse rounded bg-neutral-100" />
            </div>
          ) : !analytics || analytics.citySales.length === 0 ? (
            <p className="mt-4 rounded-md border border-dashed border-neutral-200 p-4 text-center text-sm text-neutral-500">
              No captured city sales recorded yet.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 font-medium">Orders</th>
                    <th className="py-2 pr-3 font-medium">GMV</th>
                    <th className="py-2 font-medium">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {analytics.citySales.map((city) => {
                    const shareBps = computeShareBps(city.gmvPaise, analytics.gmvPaise);
                    const jaipur = isJaipurCity(city.cityName);
                    return (
                      <tr key={city.cityId} className={jaipur ? "bg-emerald-50/40" : ""}>
                        <td className="py-2.5 pr-3 font-medium text-neutral-900">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <span>{city.cityName}</span>
                            {jaipur ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                                Launch City #1
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-neutral-700">{city.orderCount}</td>
                        <td className="py-2.5 pr-3 font-medium text-neutral-900">
                          {formatPaiseString(city.gmvPaise)}
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-neutral-200">
                              <div
                                className="h-full rounded-full bg-neutral-900"
                                style={{ width: `${Math.round(shareBps / 100)}%` }}
                              />
                            </div>
                            <span className="text-xs text-neutral-600">
                              {formatBpsPercent(shareBps)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <h2 className="text-base font-semibold text-neutral-900">Order Status Breakdown</h2>
          <p className="text-xs text-neutral-500">
            Distribution of all marketplace orders across lifecycle states.
          </p>

          {loading && !analytics ? (
            <div className="mt-4 space-y-2">
              <div className="h-7 animate-pulse rounded bg-neutral-100" />
              <div className="h-7 animate-pulse rounded bg-neutral-100" />
            </div>
          ) : orderStatusEntries.length === 0 ? (
            <p className="mt-4 rounded-md border border-dashed border-neutral-200 p-4 text-center text-sm text-neutral-500">
              No orders recorded yet.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {orderStatusEntries.map(([status, count]) => {
                const shareBps =
                  totalStatusCount > 0 ? computeShareBps(count, totalStatusCount) : 0;
                return (
                  <li key={status} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-neutral-800">
                        {formatOrderStatusLabel(status)}
                      </span>
                      <span className="text-xs text-neutral-600">
                        {count} ({formatBpsPercent(shareBps)})
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200">
                      <div
                        className="h-full rounded-full bg-neutral-800"
                        style={{ width: `${Math.round(shareBps / 100)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-lg border border-neutral-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Top Categories</h2>
            <p className="text-xs text-neutral-500">
              Top 10 pet commerce categories ranked by captured GMV.
            </p>
          </div>
          <Link href="/admin/categories" className="text-xs font-medium text-neutral-700 underline">
            Manage Categories
          </Link>
        </div>

        {loading && !analytics ? (
          <div className="mt-4 space-y-2">
            <div className="h-8 animate-pulse rounded bg-neutral-100" />
            <div className="h-8 animate-pulse rounded bg-neutral-100" />
          </div>
        ) : !analytics || analytics.topCategories.length === 0 ? (
          <p className="mt-4 rounded-md border border-dashed border-neutral-200 p-4 text-center text-sm text-neutral-500">
            No category sales recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Items Sold</th>
                  <th className="py-2 pr-3 font-medium">GMV</th>
                  <th className="py-2 font-medium">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {analytics.topCategories.map((category) => {
                  const shareBps = computeShareBps(category.gmvPaise, analytics.gmvPaise);
                  return (
                    <tr key={category.categoryId}>
                      <td className="py-2.5 pr-3 font-medium text-neutral-900">
                        {category.categoryName}
                      </td>
                      <td className="py-2.5 pr-3 text-neutral-700">{category.itemCount}</td>
                      <td className="py-2.5 pr-3 font-medium text-neutral-900">
                        {formatPaiseString(category.gmvPaise)}
                      </td>
                      <td className="py-2.5 text-xs text-neutral-600">
                        {formatBpsPercent(shareBps)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {breakdown?.dailyGmv && breakdown.dailyGmv.length > 0 ? (
        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <h2 className="text-base font-semibold text-neutral-900">Daily GMV Breakdown</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Orders</th>
                  <th className="py-2 font-medium">GMV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {breakdown.dailyGmv.map((day) => (
                  <tr key={day.date}>
                    <td className="py-2 pr-3 text-neutral-700">{day.date}</td>
                    <td className="py-2 pr-3 text-neutral-700">{day.orderCount}</td>
                    <td className="py-2 font-medium text-neutral-900">
                      {formatPaiseString(day.gmvPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
