"use client";

import { useRef, useState } from "react";
import { resolveApiBaseUrl } from "../../../../lib/api-client";
import { uploadKycDocument, validateKycFile, type UploadedKycAsset } from "./kyc-upload";
import {
  validateStoreDetails,
  type StoreDetailsErrors,
  type StoreDetailsInput,
} from "./onboarding-validation";

type KycSlotKey = "pan" | "gstOrShopAct" | "bankProof";

interface KycSlotConfig {
  key: KycSlotKey;
  label: string;
  hint: string;
}

const KYC_SLOTS: readonly KycSlotConfig[] = [
  { key: "pan", label: "PAN Card", hint: "Business or proprietor PAN (PDF/JPG/PNG, max 10 MB)" },
  {
    key: "gstOrShopAct",
    label: "GST / Shop Act License",
    hint: "Registration certificate (PDF/JPG/PNG, max 10 MB)",
  },
  {
    key: "bankProof",
    label: "Cancelled Cheque / Bank Proof",
    hint: "Clear bank account proof for payouts (PDF/JPG/PNG, max 10 MB)",
  },
];

interface SlotUploadState {
  status: "idle" | "uploading" | "uploaded" | "error";
  progress: number;
  error?: string | undefined;
  lastFile?: File | undefined;
  asset?: UploadedKycAsset | undefined;
}

const INITIAL_STORE: StoreDetailsInput = {
  storeName: "",
  ownerName: "",
  phone: "",
  gstin: "",
  addressLine: "",
  pinCode: "",
};

const INITIAL_SLOTS: Record<KycSlotKey, SlotUploadState> = {
  pan: { status: "idle", progress: 0 },
  gstOrShopAct: { status: "idle", progress: 0 },
  bankProof: { status: "idle", progress: 0 },
};

const API_BASE = resolveApiBaseUrl();

export function OnboardingWizardClient() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [store, setStore] = useState<StoreDetailsInput>(INITIAL_STORE);
  const [storeErrors, setStoreErrors] = useState<StoreDetailsErrors>({});
  const [slots, setSlots] = useState<Record<KycSlotKey, SlotUploadState>>(INITIAL_SLOTS);
  const [submitted, setSubmitted] = useState(false);

  const abortControllers = useRef<Partial<Record<KycSlotKey, AbortController>>>({});

  function updateField<K extends keyof StoreDetailsInput>(field: K, value: StoreDetailsInput[K]) {
    setStore((prev) => ({ ...prev, [field]: value }));
    setStoreErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleNextFromStep1() {
    const result = validateStoreDetails(store);
    if (!result.valid) {
      setStoreErrors(result.errors);
      return;
    }
    setStoreErrors({});
    setStep(2);
  }

  async function startSlotUpload(slotKey: KycSlotKey, file: File) {
    const validation = validateKycFile(file);
    if (!validation.valid) {
      setSlots((prev) => ({
        ...prev,
        [slotKey]: { status: "error", progress: 0, error: validation.error, lastFile: file },
      }));
      return;
    }

    abortControllers.current[slotKey]?.abort();
    const controller = new AbortController();
    abortControllers.current[slotKey] = controller;

    setSlots((prev) => ({
      ...prev,
      [slotKey]: { status: "uploading", progress: 0, lastFile: file },
    }));

    try {
      const asset = await uploadKycDocument({
        file,
        apiBaseUrl: API_BASE,
        signal: controller.signal,
        onProgress: (percent) => {
          setSlots((prev) => ({
            ...prev,
            [slotKey]: { ...prev[slotKey], progress: percent },
          }));
        },
      });

      setSlots((prev) => ({
        ...prev,
        [slotKey]: { status: "uploaded", progress: 100, asset, lastFile: file },
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setSlots((prev) => ({
        ...prev,
        [slotKey]: { status: "error", progress: 0, error: message, lastFile: file },
      }));
    }
  }

  function cancelSlotUpload(slotKey: KycSlotKey) {
    abortControllers.current[slotKey]?.abort();
    setSlots((prev) => ({
      ...prev,
      [slotKey]: { status: "idle", progress: 0 },
    }));
  }

  const allDocsUploaded = KYC_SLOTS.every((slot) => slots[slot.key].status === "uploaded");

  function handleSubmitApplication() {
    if (!allDocsUploaded) return;
    setSubmitted(true);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Seller Onboarding & KYC</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Complete store details and upload private KYC documents for Jaipur marketplace
          verification.
        </p>
      </div>

      {/* Stepper */}
      <ol className="grid grid-cols-3 gap-2 text-xs font-medium">
        {[
          { num: 1 as const, title: "1. Store Details" },
          { num: 2 as const, title: "2. Private KYC Docs" },
          { num: 3 as const, title: "3. Review & Submit" },
        ].map((item) => (
          <li
            key={item.num}
            className={`rounded-md border px-3 py-2 text-center ${
              step === item.num
                ? "border-neutral-900 bg-neutral-900 text-white"
                : step > item.num
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-neutral-200 bg-white text-neutral-500"
            }`}
          >
            {item.title}
          </li>
        ))}
      </ol>

      {/* Assumption: replace inputs/buttons with shared components/ui primitives when available */}
      {step === 1 ? (
        <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
          <h2 className="text-base font-semibold">Store Details</h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="storeName" className="block text-xs font-medium text-neutral-700">
                Store Name
              </label>
              <input
                id="storeName"
                type="text"
                value={store.storeName}
                onChange={(e) => updateField("storeName", e.target.value)}
                placeholder="PinkCity Paws"
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              {storeErrors.storeName ? (
                <p className="mt-1 text-xs text-red-600">{storeErrors.storeName}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="ownerName" className="block text-xs font-medium text-neutral-700">
                Owner Full Name
              </label>
              <input
                id="ownerName"
                type="text"
                value={store.ownerName}
                onChange={(e) => updateField("ownerName", e.target.value)}
                placeholder="Rohan Sharma"
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              {storeErrors.ownerName ? (
                <p className="mt-1 text-xs text-red-600">{storeErrors.ownerName}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="phone" className="block text-xs font-medium text-neutral-700">
                Jaipur Contact Phone
              </label>
              <input
                id="phone"
                type="tel"
                value={store.phone}
                onChange={(e) => updateField("phone", e.target.value)}
                placeholder="9829012345"
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              {storeErrors.phone ? (
                <p className="mt-1 text-xs text-red-600">{storeErrors.phone}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="gstin" className="block text-xs font-medium text-neutral-700">
                GSTIN (Optional)
              </label>
              <input
                id="gstin"
                type="text"
                value={store.gstin}
                onChange={(e) => updateField("gstin", e.target.value.toUpperCase())}
                placeholder="08ABCDE1234F1Z5"
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm uppercase focus:border-neutral-900 focus:outline-none"
              />
              {storeErrors.gstin ? (
                <p className="mt-1 text-xs text-red-600">{storeErrors.gstin}</p>
              ) : null}
            </div>
          </div>

          <div>
            <label htmlFor="addressLine" className="block text-xs font-medium text-neutral-700">
              Business Address (Jaipur)
            </label>
            <input
              id="addressLine"
              type="text"
              value={store.addressLine}
              onChange={(e) => updateField("addressLine", e.target.value)}
              placeholder="Shop 12, MI Road, Jaipur"
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
            />
            {storeErrors.addressLine ? (
              <p className="mt-1 text-xs text-red-600">{storeErrors.addressLine}</p>
            ) : null}
          </div>

          <div className="max-w-xs">
            <label htmlFor="pinCode" className="block text-xs font-medium text-neutral-700">
              Jaipur PIN Code (6 digits)
            </label>
            <input
              id="pinCode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={store.pinCode}
              onChange={(e) => updateField("pinCode", e.target.value)}
              placeholder="302001"
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
            />
            {storeErrors.pinCode ? (
              <p className="mt-1 text-xs text-red-600">{storeErrors.pinCode}</p>
            ) : null}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleNextFromStep1}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              Continue to KYC Upload
            </button>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
          <div>
            <h2 className="text-base font-semibold">Private KYC Documents</h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Files upload directly to private encrypted storage. Only object keys are stored in
              your application.
            </p>
          </div>

          <div className="space-y-3">
            {KYC_SLOTS.map((slot) => {
              const state = slots[slot.key];
              return (
                <div key={slot.key} className="rounded-md border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-neutral-900">{slot.label}</div>
                      <div className="text-xs text-neutral-500">{slot.hint}</div>
                    </div>

                    <div className="flex items-center gap-2">
                      {state.status === "uploading" ? (
                        <button
                          type="button"
                          onClick={() => cancelSlotUpload(slot.key)}
                          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          Cancel
                        </button>
                      ) : (
                        <label className="cursor-pointer rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100">
                          {state.status === "uploaded" ? "Replace File" : "Choose File"}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void startSlotUpload(slot.key, file);
                              }
                            }}
                          />
                        </label>
                      )}

                      {state.status === "error" && state.lastFile ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (state.lastFile) {
                              void startSlotUpload(slot.key, state.lastFile);
                            }
                          }}
                          className="rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                        >
                          Retry
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {state.status === "uploading" ? (
                    <div className="mt-3">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200">
                        <div
                          className="h-full bg-neutral-900 transition-all"
                          style={{ width: `${state.progress}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-neutral-500">Uploading… {state.progress}%</p>
                    </div>
                  ) : null}

                  {state.status === "uploaded" && state.asset ? (
                    <p className="mt-2 text-xs text-emerald-700">
                      Uploaded: <span className="font-medium">{state.asset.fileName}</span> (
                      <code className="font-mono">{state.asset.objectKey}</code>)
                    </p>
                  ) : null}

                  {state.status === "error" && state.error ? (
                    <p className="mt-2 text-xs text-red-600" role="alert">
                      {state.error}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Back
            </button>
            <button
              type="button"
              disabled={!allDocsUploaded}
              onClick={() => setStep(3)}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40"
            >
              Review & Submit
            </button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
          <h2 className="text-base font-semibold">Review & Submit Onboarding</h2>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-neutral-500">Store Name</dt>
              <dd className="font-medium">{store.storeName}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Owner</dt>
              <dd className="font-medium">{store.ownerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Phone</dt>
              <dd className="font-medium">{store.phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Jaipur PIN</dt>
              <dd className="font-medium">{store.pinCode}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-neutral-500">Address</dt>
              <dd className="font-medium">{store.addressLine}</dd>
            </div>
          </dl>

          <div className="space-y-1.5 border-t border-neutral-200 pt-3">
            <h3 className="text-xs font-semibold uppercase text-neutral-500">
              Uploaded Private KYC Keys
            </h3>
            {KYC_SLOTS.map((slot) => {
              const asset = slots[slot.key].asset;
              return (
                <div key={slot.key} className="flex items-center justify-between text-xs">
                  <span className="text-neutral-700">
                    {slot.label}: {asset?.fileName ?? "Missing"}
                  </span>
                  <code className="font-mono text-neutral-500">{asset?.objectKey ?? "-"}</code>
                </div>
              );
            })}
          </div>

          {submitted ? (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              Onboarding application submitted! Status: <strong>PENDING_KYC_REVIEW</strong>.
            </div>
          ) : (
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!allDocsUploaded}
                onClick={handleSubmitApplication}
                className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40"
              >
                Submit Onboarding Application
              </button>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
