"use client";

import { formatPaise, paiseToRupees, type SellerKycStatus } from "@petshelf/shared-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  fetchSellerSettings,
  updateSellerSettings,
  uploadStoreLogo,
  type SellerServicePin,
} from "./settings-api";
import {
  parseBulkJaipurPins,
  rupeesInputToPaise,
  validateStoreProfile,
  type StoreProfileErrors,
  type StoreProfileInput,
} from "./settings-validation";

const EMPTY_PROFILE: StoreProfileInput = {
  displayName: "",
  bio: "",
  phone: "",
  pickupAddress: "",
  sameDayCutoff: "14:00",
  isActive: true,
};

const KYC_BADGE_STYLE: Record<SellerKycStatus, string> = {
  APPROVED: "bg-emerald-100 text-emerald-800",
  PENDING: "bg-amber-100 text-amber-800",
  UNDER_REVIEW: "bg-blue-100 text-blue-800",
  REJECTED: "bg-red-100 text-red-800",
  SUSPENDED: "bg-red-100 text-red-800",
};

export function SettingsClient() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [profile, setProfile] = useState<StoreProfileInput>(EMPTY_PROFILE);
  const [profileErrors, setProfileErrors] = useState<StoreProfileErrors>({});
  const [kycStatus, setKycStatus] = useState<SellerKycStatus>("PENDING");
  const [logoKey, setLogoKey] = useState<string | undefined>(undefined);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);

  const [logoUploading, setLogoUploading] = useState(false);
  const [logoProgress, setLogoProgress] = useState(0);
  const [logoError, setLogoError] = useState<string | null>(null);

  const [pins, setPins] = useState<SellerServicePin[]>([]);
  const [pinInput, setPinInput] = useState("");
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSellerSettings();
      setProfile({
        displayName: data.profile.displayName,
        bio: data.profile.bio,
        phone: data.profile.phone,
        pickupAddress: data.profile.pickupAddress,
        sameDayCutoff: data.profile.sameDayCutoff,
        isActive: data.profile.isActive,
      });
      setKycStatus(data.profile.kycStatus);
      setLogoKey(data.profile.logoKey);
      setLogoUrl(data.profile.logoUrl);
      setPins(data.servicePins);
      setDirty(false);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load store settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  function updateField<K extends keyof StoreProfileInput>(key: K, value: StoreProfileInput[K]) {
    setProfile((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setSaveMessage(null);
  }

  async function handleLogoChange(file: File) {
    setLogoUploading(true);
    setLogoProgress(0);
    setLogoError(null);
    try {
      const uploaded = await uploadStoreLogo({
        file,
        onProgress: setLogoProgress,
      });
      setLogoKey(uploaded.objectKey);
      setLogoUrl(uploaded.publicUrl ?? undefined);
      setDirty(true);
      setSaveMessage(null);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Failed to upload store logo.");
    } finally {
      setLogoUploading(false);
    }
  }

  function handleAddPins() {
    const result = parseBulkJaipurPins(
      pinInput,
      pins.map((p) => p.pinCode),
    );
    if (result.validPins.length > 0) {
      setPins((prev) => [
        ...prev,
        ...result.validPins.map((pinCode) => ({ pinCode, isActive: true })),
      ]);
      setDirty(true);
      setSaveMessage(null);
      setPinInput("");
    }

    const notes: string[] = [];
    if (result.validPins.length > 0) {
      notes.push(`Added ${result.validPins.length} Jaipur PIN(s).`);
    }
    if (result.invalidTokens.length > 0) {
      notes.push(`Ignored invalid/non-Jaipur PIN(s): ${result.invalidTokens.join(", ")}.`);
    }
    if (result.duplicatesSkipped > 0) {
      notes.push(`Skipped ${result.duplicatesSkipped} duplicate(s).`);
    }
    setPinFeedback(notes.join(" ") || "Enter at least one 6-digit Jaipur PIN (302xxx).");
  }

  function togglePinActive(pinCode: string) {
    setPins((prev) =>
      prev.map((p) => (p.pinCode === pinCode ? { ...p, isActive: !p.isActive } : p)),
    );
    setDirty(true);
    setSaveMessage(null);
  }

  function updatePinMinOrder(pinCode: string, rawRupees: string) {
    const parsed = rupeesInputToPaise(rawRupees);
    if (!parsed.valid) return;
    setPins((prev) =>
      prev.map((p) => (p.pinCode === pinCode ? { ...p, minOrderPaise: parsed.paise } : p)),
    );
    setDirty(true);
    setSaveMessage(null);
  }

  function removePin(pinCode: string) {
    setPins((prev) => prev.filter((p) => p.pinCode !== pinCode));
    setDirty(true);
    setSaveMessage(null);
  }

  async function handleSave() {
    setSaveError(null);
    setSaveMessage(null);
    const check = validateStoreProfile(profile);
    if (!check.valid) {
      setProfileErrors(check.errors);
      return;
    }
    setProfileErrors({});
    setSaving(true);
    try {
      const updated = await updateSellerSettings({
        ...profile,
        ...(logoKey !== undefined ? { logoKey } : {}),
        servicePins: pins,
      });
      setPins(updated.servicePins);
      setDirty(false);
      setSaveMessage("Store profile and serviceable PINs saved.");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-neutral-500">Loading store settings...</p>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Store Settings & Serviceable PINs
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage your Jaipur store profile, delivery cutoff, and serviceable 302xxx PIN codes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${KYC_BADGE_STYLE[kycStatus]}`}
          >
            KYC: {kycStatus}
          </span>
          {kycStatus !== "APPROVED" ? (
            <Link
              href="/seller/onboarding"
              className="text-xs font-medium text-neutral-900 underline"
            >
              Update KYC
            </Link>
          ) : null}
        </div>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadSettings()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Store Profile Section */}
      <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Store Profile</h2>
          <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
            <input
              type="checkbox"
              checked={profile.isActive}
              onChange={(e) => updateField("isActive", e.target.checked)}
            />
            {profile.isActive ? "Store Active" : "Paused (Holiday Mode)"}
          </label>
        </div>

        {/* Store Logo */}
        <div className="flex flex-wrap items-center gap-4 border-b border-neutral-200 pb-4">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Store logo"
              className="h-14 w-14 rounded-md border border-neutral-200 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400">
              Logo
            </div>
          )}
          <div className="space-y-1">
            <label className="inline-block cursor-pointer rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100">
              {logoUploading ? `Uploading (${logoProgress}%)...` : "Upload Store Logo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={logoUploading}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLogoChange(file);
                }}
              />
            </label>
            <p className="text-xs text-neutral-500">JPEG, PNG, or WebP up to 5 MB.</p>
            {logoError ? <p className="text-xs text-red-600">{logoError}</p> : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="displayName" className="block text-xs font-medium text-neutral-700">
              Store Display Name
            </label>
            <input
              id="displayName"
              type="text"
              value={profile.displayName}
              onChange={(e) => updateField("displayName", e.target.value)}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {profileErrors.displayName ? (
              <p className="mt-1 text-xs text-red-600">{profileErrors.displayName}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="phone" className="block text-xs font-medium text-neutral-700">
              Contact Phone
            </label>
            <input
              id="phone"
              type="tel"
              value={profile.phone}
              onChange={(e) => updateField("phone", e.target.value)}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {profileErrors.phone ? (
              <p className="mt-1 text-xs text-red-600">{profileErrors.phone}</p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor="bio" className="block text-xs font-medium text-neutral-700">
            Short Store Bio
          </label>
          <textarea
            id="bio"
            rows={2}
            value={profile.bio}
            onChange={(e) => updateField("bio", e.target.value)}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          {profileErrors.bio ? (
            <p className="mt-1 text-xs text-red-600">{profileErrors.bio}</p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="pickupAddress" className="block text-xs font-medium text-neutral-700">
              Jaipur Pickup / Store Address
            </label>
            <input
              id="pickupAddress"
              type="text"
              value={profile.pickupAddress}
              onChange={(e) => updateField("pickupAddress", e.target.value)}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {profileErrors.pickupAddress ? (
              <p className="mt-1 text-xs text-red-600">{profileErrors.pickupAddress}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="sameDayCutoff" className="block text-xs font-medium text-neutral-700">
              Same-Day Cutoff (HH:MM)
            </label>
            <input
              id="sameDayCutoff"
              type="text"
              value={profile.sameDayCutoff}
              onChange={(e) => updateField("sameDayCutoff", e.target.value)}
              placeholder="14:00"
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {profileErrors.sameDayCutoff ? (
              <p className="mt-1 text-xs text-red-600">{profileErrors.sameDayCutoff}</p>
            ) : null}
          </div>
        </div>
      </section>

      {/* Serviceable Jaipur PINs Section */}
      <section className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
        <div>
          <h2 className="text-base font-semibold">Serviceable Jaipur PIN Codes</h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Add a single 6-digit Jaipur PIN (302xxx) or bulk-paste comma, space, or
            newline-separated PINs.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            rows={2}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="e.g. 302001, 302015, 302017"
            aria-label="Add Jaipur PIN codes"
            className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={handleAddPins}
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Add PINs
          </button>
        </div>

        {pinFeedback ? <p className="text-xs text-neutral-600">{pinFeedback}</p> : null}

        {pins.length === 0 ? (
          <p className="rounded-md border border-dashed border-neutral-200 p-4 text-center text-xs text-neutral-500">
            No serviceable Jaipur PIN codes configured yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-neutral-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 uppercase text-neutral-500">
                <tr>
                  <th className="px-3 py-2 font-medium">PIN Code</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Min Order (₹ optional)</th>
                  <th className="px-3 py-2 text-right font-medium">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pins.map((pin) => (
                  <tr key={pin.pinCode}>
                    <td className="px-3 py-2 font-mono font-medium text-neutral-900">
                      {pin.pinCode}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => togglePinActive(pin.pinCode)}
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          pin.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-neutral-100 text-neutral-600"
                        }`}
                      >
                        {pin.isActive ? "Active" : "Paused"}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        defaultValue={
                          pin.minOrderPaise !== undefined
                            ? String(paiseToRupees(pin.minOrderPaise))
                            : ""
                        }
                        onBlur={(e) => updatePinMinOrder(pin.pinCode, e.target.value)}
                        placeholder="No min"
                        aria-label={`Minimum order for ${pin.pinCode}`}
                        className="w-24 rounded border border-neutral-300 px-2 py-1 text-xs"
                      />
                      {pin.minOrderPaise !== undefined ? (
                        <span className="ml-2 text-neutral-500">
                          ({formatPaise(pin.minOrderPaise)})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => removePin(pin.pinCode)}
                        className="text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dirty state & Save bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white px-5 py-3">
        <div className="text-xs">
          {saveError ? (
            <span className="text-red-700" role="alert">
              {saveError}
            </span>
          ) : saveMessage ? (
            <span className="text-emerald-700" role="status">
              {saveMessage}
            </span>
          ) : dirty ? (
            <span className="font-medium text-amber-700">You have unsaved changes.</span>
          ) : (
            <span className="text-neutral-500">All changes saved.</span>
          )}
        </div>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => void handleSave()}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40"
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  );
}
