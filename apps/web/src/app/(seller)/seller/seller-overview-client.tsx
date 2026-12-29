"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { fetchSellerSettings, type SellerSettingsData } from "./settings/settings-api";
import { computeSellerReadiness, type OverviewKycState } from "./seller-readiness";

const BANNER_STYLE: Record<OverviewKycState, string> = {
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-900",
  PENDING: "border-amber-200 bg-amber-50 text-amber-900",
  UNDER_REVIEW: "border-blue-200 bg-blue-50 text-blue-900",
  REJECTED: "border-red-200 bg-red-50 text-red-900",
  SUSPENDED: "border-red-200 bg-red-50 text-red-900",
  NOT_STARTED: "border-neutral-200 bg-white text-neutral-900",
};

export function SellerOverviewClient() {
  const [settings, setSettings] = useState<SellerSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSellerSettings();
      setSettings(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load seller overview.");
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const readiness = computeSellerReadiness(settings);

  if (loading) {
    return <p className="text-sm text-neutral-500">Loading seller overview...</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Seller Overview</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Track your Jaipur store verification and launch readiness.
        </p>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* KYC & Onboarding Status Banner */}
      <section className={`rounded-lg border p-5 ${BANNER_STYLE[readiness.kycState]}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide">
              KYC & Onboarding Status: {readiness.kycState}
            </div>
            <p className="mt-1 text-sm">
              {readiness.kycState === "APPROVED"
                ? "Your store is KYC verified and ready for Jaipur marketplace operations."
                : readiness.kycState === "REJECTED"
                  ? "Your KYC submission needs updates before approval."
                  : readiness.kycState === "PENDING" || readiness.kycState === "UNDER_REVIEW"
                    ? "Your private KYC documents are under Admin review."
                    : "Complete your store details and upload private KYC documents to get started."}
            </p>
            {readiness.rejectionReason ? (
              <p className="mt-1 text-xs font-medium">Reason: {readiness.rejectionReason}</p>
            ) : null}
          </div>
          <Link
            href="/seller/onboarding"
            className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
          >
            {readiness.kycState === "APPROVED" ? "View Onboarding" : "Go to Onboarding / KYC"}
          </Link>
        </div>
      </section>

      {/* Store Readiness Checklist */}
      <section className="rounded-lg border border-neutral-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Store Readiness Checklist</h2>
            <p className="text-xs text-neutral-500">
              {readiness.completedCount} of {readiness.totalCount} requirements completed
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              readiness.isStoreReady
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {readiness.isStoreReady ? "Ready" : "Action Needed"}
          </span>
        </div>

        <ul className="divide-y divide-neutral-200">
          {readiness.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold ${
                    item.completed
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-neutral-100 text-neutral-500"
                  }`}
                >
                  {item.completed ? "✓" : "•"}
                </span>
                <span className={item.completed ? "text-neutral-900" : "text-neutral-600"}>
                  {item.label}
                </span>
              </div>
              <Link
                href={item.href}
                className="text-xs font-medium text-neutral-900 underline hover:text-neutral-700"
              >
                {item.ctaLabel}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
