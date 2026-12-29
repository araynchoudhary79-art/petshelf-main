"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { type SellerKycStatus } from "@petshelf/shared-types";
import {
  approveSellerKyc,
  fetchKycSubmissions,
  presignKycDocumentView,
  rejectSellerKyc,
  validateRejectionReason,
  type KycDocumentItem,
  type KycSubmissionItem,
} from "./kyc-admin-api";
import { computeRemainingSeconds, parseExpiresAtMs } from "./kyc-viewer";

type FilterTab = "PENDING" | "APPROVED" | "REJECTED";

const FILTER_TABS: readonly { label: string; value: FilterTab }[] = [
  { label: "Pending", value: "PENDING" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
];

interface ActivePreview {
  url: string;
  expiresAtMs: number;
  document: KycDocumentItem;
}

export function KycQueueClient() {
  const [activeTab, setActiveTab] = useState<FilterTab>("PENDING");
  const [search, setSearch] = useState("");
  const [submissions, setSubmissions] = useState<KycSubmissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [preview, setPreview] = useState<ActivePreview | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [decisionModal, setDecisionModal] = useState<{
    submission: KycSubmissionItem;
    action: "APPROVE" | "REJECT";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQueue = useCallback(async (tab: FilterTab) => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await fetchKycSubmissions(tab);
      setSubmissions(items);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load KYC queue.");
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue(activeTab);
  }, [activeTab, loadQueue]);

  useEffect(() => {
    if (!preview) {
      setRemainingSeconds(0);
      return;
    }

    const tick = () => {
      const left = computeRemainingSeconds(preview.expiresAtMs);
      setRemainingSeconds(left);
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [preview]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return submissions.filter((item) => {
      if (item.status !== activeTab) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.storeName.toLowerCase().includes(query) ||
        item.ownerName.toLowerCase().includes(query) ||
        item.pinCode.includes(query)
      );
    });
  }, [submissions, activeTab, search]);

  async function openDocumentPreview(doc: KycDocumentItem) {
    setLoadingDocId(doc.id);
    setPreviewError(null);
    try {
      const data = await presignKycDocumentView(doc.objectKey);
      const expiresAtMs = parseExpiresAtMs(data.expiresAt, data.expiresInSeconds);
      setPreview({
        url: data.viewUrl || data.url,
        expiresAtMs,
        document: doc,
      });
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Could not load KYC document preview.");
    } finally {
      setLoadingDocId(null);
    }
  }

  async function handleConfirmDecision() {
    if (!decisionModal) return;
    setDecisionError(null);

    if (decisionModal.action === "REJECT") {
      const check = validateRejectionReason(reason);
      if (!check.valid) {
        setDecisionError(check.error ?? "Rejection reason is required.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const targetId = decisionModal.submission.id;
      if (decisionModal.action === "APPROVE") {
        await approveSellerKyc(targetId);
        setSubmissions((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? { ...item, status: "APPROVED" as SellerKycStatus, rejectionReason: undefined }
              : item,
          ),
        );
      } else {
        const result = await rejectSellerKyc(targetId, reason);
        setSubmissions((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? { ...item, status: "REJECTED" as SellerKycStatus, rejectionReason: result.reason }
              : item,
          ),
        );
      }
      setDecisionModal(null);
      setReason("");
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : "Could not submit KYC decision.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Seller KYC Verification Queue</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Inspect private seller KYC documents via 60-second presigned URLs before activating
          stores.
        </p>
      </div>

      {/* Filter tabs + search */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="KYC status filter">
          {FILTER_TABS.map((tab) => {
            const selected = activeTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  selected
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search store, owner, or Jaipur PIN..."
          aria-label="Search KYC submissions"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm focus:border-neutral-900 focus:outline-none sm:w-72"
        />
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadQueue(activeTab)}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Assumption: replace table/buttons with shared components/ui primitives when available */}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Seller / Store</th>
              <th className="px-4 py-3 font-medium">Jaipur PIN & GSTIN</th>
              <th className="px-4 py-3 font-medium">Private Documents</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading seller KYC submissions...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No {activeTab.toLowerCase()} KYC submissions match your filter.
                </td>
              </tr>
            ) : (
              filtered.map((sub) => (
                <tr key={sub.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium text-neutral-900">{sub.storeName}</div>
                    <div className="text-xs text-neutral-600">
                      {sub.ownerName} · {sub.phone}
                    </div>
                    <div className="text-xs text-neutral-400">{sub.submittedAt}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-700">
                    <div>
                      {sub.city} · <span className="font-medium">{sub.pinCode}</span>
                    </div>
                    <div className="text-neutral-500">GSTIN: {sub.gstin ?? "Not provided"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {sub.documents.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          disabled={loadingDocId === doc.id}
                          onClick={() => void openDocumentPreview(doc)}
                          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                        >
                          {loadingDocId === doc.id ? "Loading..." : `View ${doc.label}`}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        sub.status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-800"
                          : sub.status === "REJECTED"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {sub.status}
                    </span>
                    {sub.rejectionReason ? (
                      <p className="mt-1 text-xs text-red-700">Reason: {sub.rejectionReason}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setDecisionError(null);
                          setDecisionModal({ submission: sub, action: "APPROVE" });
                        }}
                        className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setDecisionError(null);
                          setDecisionModal({ submission: sub, action: "REJECT" });
                        }}
                        className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {previewError ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {previewError}
        </div>
      ) : null}

      {/* Inline 60-second private document viewer */}
      {preview ? (
        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{preview.document.label}</h2>
              <p className="text-xs text-neutral-500">
                {remainingSeconds > 0
                  ? `Private 60s link expires in ${remainingSeconds}s`
                  : "Signed URL expired (0s) — click Refresh 60s Link to view again"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loadingDocId === preview.document.id}
                onClick={() => void openDocumentPreview(preview.document)}
                className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:bg-neutral-100 disabled:opacity-50"
              >
                Refresh 60s Link
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-md px-2.5 py-1 text-xs text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
          </div>

          {remainingSeconds === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-md bg-neutral-100 text-sm text-neutral-600">
              Preview masked because the 60-second signed URL expired.
            </div>
          ) : preview.document.contentType === "application/pdf" ? (
            <iframe
              src={preview.url}
              title={preview.document.label}
              className="h-96 w-full rounded-md border border-neutral-200"
            />
          ) : (
            <img
              src={preview.url}
              alt={preview.document.label}
              className="max-h-96 rounded-md border border-neutral-200 object-contain"
            />
          )}
        </section>
      ) : null}

      {/* Approve / Reject modal */}
      {decisionModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">
              {decisionModal.action === "APPROVE" ? "Approve Seller KYC" : "Reject Seller KYC"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              Store: <span className="font-medium">{decisionModal.submission.storeName}</span>
            </p>

            {decisionModal.action === "REJECT" ? (
              <div className="mt-4">
                <label
                  htmlFor="kyc-rejection-reason"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Rejection reason (required, min 5 characters)
                </label>
                <textarea
                  id="kyc-rejection-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. PAN document is blurred or does not match owner name."
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
                />
              </div>
            ) : null}

            {decisionError ? (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {decisionError}
              </p>
            ) : null}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmDecision()}
                className={`rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 ${
                  decisionModal.action === "APPROVE"
                    ? "bg-neutral-900 hover:bg-neutral-800"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {decisionModal.action === "APPROVE" ? "Confirm Approval" : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
