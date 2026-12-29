"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import {
  fetchAdminAuditLogs,
  getAuditActionBadgeClass,
  safeFormatMetadataJson,
  type AdminAuditLog,
  type AuditLogPaginationMeta,
} from "./audit-logs-api";

const PAGE_LIMIT = 20;

export function AuditLogsClient() {
  const [items, setItems] = useState<AdminAuditLog[]>([]);
  const [meta, setMeta] = useState<AuditLogPaginationMeta>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [page, setPage] = useState(1);

  const [actorId, setActorId] = useState("");
  const [actorRole, setActorRole] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminAuditLogs({
        actorId,
        actorRole,
        action,
        entityType,
        from: fromDate,
        to: toDate,
        page,
        limit: PAGE_LIMIT,
      });
      setItems(result.items);
      setMeta(result.meta);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load audit logs.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [actorId, actorRole, action, entityType, fromDate, toDate, page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const resetFilters = () => {
    setActorId("");
    setActorRole("");
    setAction("");
    setEntityType("");
    setFromDate("");
    setToDate("");
    setPage(1);
    setExpandedId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Audit Logs</h1>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              Immutable Audit Trail
            </span>
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Append-only administrative and system security events with redacted JSON metadata.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadLogs()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <section className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="audit-actor-id" className="block text-xs font-medium text-neutral-600">
            Actor ID (UUID)
          </label>
          <input
            id="audit-actor-id"
            type="text"
            value={actorId}
            onChange={(e) => {
              setActorId(e.target.value);
              setPage(1);
            }}
            placeholder="11111111-1111-4111-..."
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="audit-actor-role" className="block text-xs font-medium text-neutral-600">
            Actor Role
          </label>
          <select
            id="audit-actor-role"
            value={actorRole}
            onChange={(e) => {
              setActorRole(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">All Roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="SELLER">SELLER</option>
            <option value="CUSTOMER">CUSTOMER</option>
            <option value="SYSTEM">SYSTEM</option>
          </select>
        </div>
        <div>
          <label htmlFor="audit-action" className="block text-xs font-medium text-neutral-600">
            Action
          </label>
          <input
            id="audit-action"
            type="text"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            placeholder="SELLER_KYC_APPROVED"
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="audit-entity-type" className="block text-xs font-medium text-neutral-600">
            Entity Type
          </label>
          <input
            id="audit-entity-type"
            type="text"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            placeholder="Seller, Order, Product..."
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="audit-from" className="block text-xs font-medium text-neutral-600">
            From Date
          </label>
          <input
            id="audit-from"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="audit-to" className="block text-xs font-medium text-neutral-600">
              To Date
            </label>
            <input
              id="audit-to"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Clear
          </button>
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
            onClick={() => void loadLogs()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
        {loading && items.length === 0 ? (
          <div className="p-6 text-center text-sm text-neutral-500">Loading audit logs...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No audit log entries match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Entity</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                  <th className="px-4 py-3 font-medium">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {items.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  return (
                    <Fragment key={entry.id}>
                      <tr className="hover:bg-neutral-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-600">
                          {new Date(entry.createdAt).toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-semibold text-neutral-900">
                            {entry.actorRole}
                          </div>
                          <div className="font-mono text-[11px] text-neutral-500">
                            {entry.actorId ?? "system"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${getAuditActionBadgeClass(entry.action)}`}
                          >
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium text-neutral-900">
                            {entry.entityType}
                          </div>
                          <div className="font-mono text-[11px] text-neutral-500">
                            {entry.entityId}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-neutral-600">
                          {entry.ipAddress ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            aria-expanded={isExpanded}
                            className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                          >
                            {isExpanded ? "Hide JSON" : "Inspect JSON"}
                          </button>
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr className="bg-neutral-50">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="text-[11px] font-medium uppercase text-neutral-500">
                              Redacted Metadata Snapshot
                            </div>
                            <pre className="mt-1.5 max-h-64 overflow-auto rounded-md border border-neutral-200 bg-white p-3 font-mono text-xs text-neutral-800">
                              {safeFormatMetadataJson(entry.metadata)}
                            </pre>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex items-center justify-between text-xs text-neutral-600">
        <span>
          Page {meta.page} of {Math.max(1, meta.totalPages)} ({meta.total} total entries)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1 font-medium text-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || meta.totalPages === 0 || page >= meta.totalPages}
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
