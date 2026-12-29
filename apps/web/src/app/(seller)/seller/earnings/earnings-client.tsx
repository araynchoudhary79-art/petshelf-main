"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  fetchSellerEarnings,
  validateEarningsDateRange,
  type SellerEarningsResponse,
} from "./earnings-api";
import { downloadSellerPayoutsCsv } from "./payout-csv";

export function EarningsClient() {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedFrom, setAppliedFrom] = useState("");
  const [appliedTo, setAppliedTo] = useState("");
  const [page, setPage] = useState(1);

  const [dateError, setDateError] = useState<string | null>(null);
  const [earnings, setEarnings] = useState<SellerEarningsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadEarnings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSellerEarnings({
        from: appliedFrom || undefined,
        to: appliedTo || undefined,
        page,
        limit: 20,
      });
      setEarnings(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load seller earnings.");
    } finally {
      setLoading(false);
    }
  }, [appliedFrom, appliedTo, page]);

  useEffect(() => {
    void loadEarnings();
  }, [loadEarnings]);

  const handleApplyDateFilter = (event: FormEvent) => {
    event.preventDefault();
    const check = validateEarningsDateRange(fromDate, toDate);
    if (!check.valid) {
      setDateError(check.error ?? "Invalid date range.");
      return;
    }
    setDateError(null);
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    setPage(1);
  };

  const handleDownloadCsv = async () => {
    const check = validateEarningsDateRange(fromDate, toDate);
    if (!check.valid) {
      setDateError(check.error ?? "Invalid date range.");
      return;
    }
    setExportError(null);
    setExporting(true);
    try {
      await downloadSellerPayoutsCsv({
        from: appliedFrom || fromDate || undefined,
        to: appliedTo || toDate || undefined,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to download payouts CSV.");
    } finally {
      setExporting(false);
    }
  };

  const totals = earnings?.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            Sales &amp; Payouts
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Track gross sales, platform commission, pending settlements, and double-entry payout
            CSVs.
          </p>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleDownloadCsv()}
          className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {exporting ? "Exporting CSV..." : "Download Payout CSV"}
        </button>
      </div>

      {exportError ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
        >
          {exportError}
        </div>
      ) : null}

      {/* Date Range Filter */}
      <form
        onSubmit={handleApplyDateFilter}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-neutral-200 bg-white p-4"
      >
        <div>
          <label
            htmlFor="earnings-from"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            From Date
          </label>
          <input
            id="earnings-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="earnings-to" className="mb-1 block text-xs font-medium text-neutral-700">
            To Date
          </label>
          <input
            id="earnings-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-md border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
        >
          Apply Filter
        </button>
        {fromDate || toDate ? (
          <button
            type="button"
            onClick={() => {
              setFromDate("");
              setToDate("");
              setAppliedFrom("");
              setAppliedTo("");
              setDateError(null);
              setPage(1);
            }}
            className="rounded-md px-2.5 py-1.5 text-xs text-neutral-600 hover:underline"
          >
            Clear
          </button>
        ) : null}
        {dateError ? (
          <p role="alert" className="w-full text-xs text-red-600">
            {dateError}
          </p>
        ) : null}
      </form>

      {loading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          Loading earnings summary...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadEarnings()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : earnings && totals ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Gross Sales</div>
              <div className="mt-1 text-2xl font-semibold text-neutral-900">
                {formatPaise(totals.grossSalesPaise)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Platform Commission</div>
              <div className="mt-1 text-2xl font-semibold text-neutral-900">
                {formatPaise(totals.totalCommissionPaise)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Pending Settlement</div>
              <div className="mt-1 text-2xl font-semibold text-amber-700">
                {formatPaise(totals.pendingSettlementPaise)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Net Settled Payouts</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-700">
                {formatPaise(totals.settledPaise)}
              </div>
            </div>
          </div>

          {/* Settlements History */}
          <section className="rounded-lg border border-neutral-200 bg-white">
            <div className="border-b border-neutral-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-neutral-900">Settlement History</h2>
            </div>
            {earnings.settlements.length === 0 ? (
              <p className="p-6 text-center text-xs text-neutral-500">
                No weekly settlements generated yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                  <thead className="bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Settlement Window</th>
                      <th className="px-4 py-2.5 font-semibold">Gross</th>
                      <th className="px-4 py-2.5 font-semibold">Commission</th>
                      <th className="px-4 py-2.5 font-semibold">Net Payable</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {earnings.settlements.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 text-neutral-800">
                          {new Date(s.periodStart).toLocaleDateString("en-IN")} –{" "}
                          {new Date(s.periodEnd).toLocaleDateString("en-IN")}
                        </td>
                        <td className="px-4 py-2.5">{formatPaise(s.grossPaise)}</td>
                        <td className="px-4 py-2.5">-{formatPaise(s.commissionPaise)}</td>
                        <td className="px-4 py-2.5 font-semibold text-neutral-900">
                          {formatPaise(s.netPayablePaise)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-800">
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* SubOrder Earnings Ledger */}
          <section className="rounded-lg border border-neutral-200 bg-white">
            <div className="border-b border-neutral-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-neutral-900">
                SubOrder Earnings Breakdown
              </h2>
            </div>
            {earnings.data.length === 0 ? (
              <p className="p-6 text-center text-xs text-neutral-500">
                No sub-order earnings found for the selected date range.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                    <thead className="bg-neutral-50 text-neutral-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">SubOrder #</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                        <th className="px-4 py-2.5 font-semibold">Gross</th>
                        <th className="px-4 py-2.5 font-semibold">Commission</th>
                        <th className="px-4 py-2.5 font-semibold">Seller Net</th>
                        <th className="px-4 py-2.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {earnings.data.map((row) => (
                        <tr key={row.subOrderId}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-neutral-900">
                            {row.subOrderNumber}
                          </td>
                          <td className="px-4 py-2.5">{row.status}</td>
                          <td className="px-4 py-2.5">{formatPaise(row.subtotalPaise)}</td>
                          <td className="px-4 py-2.5">-{formatPaise(row.commissionPaise)}</td>
                          <td className="px-4 py-2.5 font-semibold text-neutral-900">
                            {formatPaise(row.sellerNetPaise)}
                          </td>
                          <td className="px-4 py-2.5 text-neutral-500">
                            {new Date(row.createdAt).toLocaleDateString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-2.5 text-xs text-neutral-600">
                  <span>
                    Page {earnings.meta.page} of {Math.max(1, earnings.meta.totalPages)} (
                    {earnings.meta.total} total)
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
                      disabled={page >= Math.max(1, earnings.meta.totalPages)}
                      onClick={() =>
                        setPage((p) => Math.min(Math.max(1, earnings.meta.totalPages), p + 1))
                      }
                      className="rounded border border-neutral-300 px-2.5 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
