"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchAdminFraudAlerts,
  fetchAdminFraudAlertsDetailed,
  filterAndPaginateFraudAlerts,
  formatFraudRuleLabel,
  getFraudSeverityBadgeClass,
  resolveFraudEntityHref,
  type AdminFraudAlert,
  type AdminFraudAlertDetail,
  type FraudSeverity,
} from "./fraud-api";

const SEVERITY_TABS: ReadonlyArray<"ALL" | FraudSeverity> = ["ALL", "HIGH", "MEDIUM", "LOW"];
const PAGE_LIMIT = 15;

export function FraudAlertsClient() {
  const [alerts, setAlerts] = useState<AdminFraudAlert[]>([]);
  const [detailsById, setDetailsById] = useState<Map<string, AdminFraudAlertDetail>>(new Map());
  const [detailsAvailable, setDetailsAvailable] = useState<boolean>(false);

  const [severity, setSeverity] = useState<"ALL" | FraudSeverity>("ALL");
  const [ruleCode, setRuleCode] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [selectedAlert, setSelectedAlert] = useState<AdminFraudAlert | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [list, detailed] = await Promise.all([
        fetchAdminFraudAlerts(),
        fetchAdminFraudAlertsDetailed().catch(() => null),
      ]);
      setAlerts(list);
      if (detailed) {
        const map = new Map<string, AdminFraudAlertDetail>();
        for (const item of detailed) {
          if (item.id) map.set(item.id, item);
        }
        setDetailsById(map);
        setDetailsAvailable(true);
      } else {
        setDetailsById(new Map());
        setDetailsAvailable(false);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load fraud alerts.");
      setAlerts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const ruleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const alert of alerts) set.add(alert.ruleCode);
    return Array.from(set).sort();
  }, [alerts]);

  const countsBySeverity = useMemo(() => {
    const counts = { ALL: alerts.length, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const alert of alerts) {
      counts[alert.severity] += 1;
    }
    return counts;
  }, [alerts]);

  const paginated = useMemo(
    () => filterAndPaginateFraudAlerts(alerts, { severity, ruleCode, search }, page, PAGE_LIMIT),
    [alerts, severity, ruleCode, search, page],
  );

  const selectedDetail = selectedAlert ? (detailsById.get(selectedAlert.id) ?? null) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Fraud &amp; Risk Alerts</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Live DB-backed risk signals covering seller cancellation spikes, account lockouts, order
            velocity, and webhook failures.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAlerts()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SEVERITY_TABS.map((tab) => {
          const active = severity === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setSeverity(tab);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100"
              }`}
            >
              {tab} ({countsBySeverity[tab]})
            </button>
          );
        })}
      </div>

      <section className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <label htmlFor="fraud-search" className="block text-xs font-medium text-neutral-600">
            Search alerts
          </label>
          <input
            id="fraud-search"
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search rule, entity ID, or summary..."
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="fraud-rule" className="block text-xs font-medium text-neutral-600">
            Rule Triggered
          </label>
          <select
            id="fraud-rule"
            value={ruleCode}
            onChange={(e) => {
              setRuleCode(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">All Rules</option>
            {ruleOptions.map((code) => (
              <option key={code} value={code}>
                {formatFraudRuleLabel(code)}
              </option>
            ))}
          </select>
        </div>
      </section>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAlerts()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="overflow-hidden rounded-lg border border-neutral-200 bg-white lg:col-span-2">
          {loading && alerts.length === 0 ? (
            <div className="p-6 text-center text-sm text-neutral-500">Loading fraud alerts...</div>
          ) : paginated.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-neutral-500">
              No active fraud alerts match the current filters.
            </div>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {paginated.items.map((alert) => {
                const entityHref = resolveFraudEntityHref(alert.entityType, alert.entityId);
                const isSelected = selectedAlert?.id === alert.id;
                return (
                  <li
                    key={alert.id}
                    className={`p-4 transition-colors ${isSelected ? "bg-neutral-50" : "hover:bg-neutral-50/70"}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getFraudSeverityBadgeClass(alert.severity)}`}
                        >
                          {alert.severity}
                        </span>
                        <span className="text-xs font-semibold text-neutral-900">
                          {formatFraudRuleLabel(alert.ruleCode)}
                        </span>
                      </div>
                      <span className="text-xs text-neutral-500">
                        {new Date(alert.createdAt).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-neutral-800">{alert.summary}</p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-neutral-500">{alert.entityType}:</span>
                        {entityHref ? (
                          <Link href={entityHref} className="font-mono text-neutral-900 underline">
                            {alert.entityId}
                          </Link>
                        ) : (
                          <span className="font-mono text-neutral-700">{alert.entityId}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedAlert(alert)}
                        className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        Inspect Evidence
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="rounded-lg border border-neutral-200 bg-white p-4">
          <h2 className="text-base font-semibold text-neutral-900">Alert Evidence</h2>
          {!selectedAlert ? (
            <p className="mt-2 text-sm text-neutral-500">
              Select any alert to inspect its rule details and linked entity context.
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getFraudSeverityBadgeClass(selectedAlert.severity)}`}
                >
                  {selectedAlert.severity}
                </span>
                <span className="text-xs font-medium text-neutral-700">
                  {formatFraudRuleLabel(selectedAlert.ruleCode)}
                </span>
              </div>
              <p className="text-neutral-800">{selectedAlert.summary}</p>
              <dl className="space-y-1 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-neutral-500">Entity Type</dt>
                  <dd className="font-medium text-neutral-900">{selectedAlert.entityType}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-neutral-500">Entity ID</dt>
                  <dd className="font-mono text-neutral-900">{selectedAlert.entityId}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-neutral-500">Detected At</dt>
                  <dd className="text-neutral-900">
                    {new Date(selectedAlert.createdAt).toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>

              {selectedDetail ? (
                <div>
                  <div className="text-[11px] font-medium uppercase text-neutral-500">
                    Extended Evidence
                  </div>
                  <pre className="mt-1 max-h-56 overflow-auto rounded-md border border-neutral-200 bg-neutral-50 p-2 font-mono text-[11px] text-neutral-800">
                    {JSON.stringify(selectedDetail, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="rounded-md border border-dashed border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
                  {detailsAvailable
                    ? "No extra evidence record found for this alert."
                    : "Extended evidence endpoint (/admin/fraud-alerts/detailed) is not mounted on this API version. Showing core alert payload."}
                </p>
              )}

              <Link
                href="/admin/audit-logs"
                className="inline-block text-xs font-medium text-neutral-900 underline"
              >
                Cross-check in Audit Logs
              </Link>
            </div>
          )}
        </aside>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-600">
        <span>
          Page {paginated.page} of {Math.max(1, paginated.totalPages)} ({paginated.total} matching
          alerts)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || paginated.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1 font-medium text-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={
              loading || paginated.totalPages === 0 || paginated.page >= paginated.totalPages
            }
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1 font-medium text-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
