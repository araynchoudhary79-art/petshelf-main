"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CitiesApiError,
  checkServiceability,
  createBulkPincodes,
  createCity,
  createPincode,
  fetchCities,
  fetchCityPincodes,
  type AdminCityItem,
  type AdminPincodeItem,
  type ServiceabilityResult,
} from "./cities-api";
import {
  isJaipurPincode,
  isValidIndianPincode,
  normalizeCitySlug,
  parseBulkPincodes,
  validateCityInput,
  validatePincodeEntry,
  type CityFormInput,
  type PincodeFormInput,
} from "./cities-validation";

function isLaunchCity(city: AdminCityItem): boolean {
  return city.slug.toLowerCase() === "jaipur" || city.name.trim().toLowerCase() === "jaipur";
}

export function CitiesClient() {
  const [cities, setCities] = useState<AdminCityItem[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [loadingCities, setLoadingCities] = useState(true);
  const [citiesError, setCitiesError] = useState<string | null>(null);

  const [pincodesByCity, setPincodesByCity] = useState<Record<string, AdminPincodeItem[]>>({});
  const [loadingPincodes, setLoadingPincodes] = useState(false);
  const [pincodeSearch, setPincodeSearch] = useState("");
  const [pincodeFilter, setPincodeFilter] = useState<"ALL" | "ACTIVE" | "PAUSED">("ALL");

  const [showAddCityModal, setShowAddCityModal] = useState(false);
  const [cityForm, setCityForm] = useState<CityFormInput>({
    name: "",
    state: "",
    slug: "",
    isActive: true,
  });
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [cityFormErrors, setCityFormErrors] = useState<
    Partial<Record<keyof CityFormInput, string>>
  >({});
  const [savingCity, setSavingCity] = useState(false);
  const [citySaveError, setCitySaveError] = useState<string | null>(null);

  const [singlePinForm, setSinglePinForm] = useState<PincodeFormInput>({
    pincode: "",
    zoneName: "",
    isActive: true,
    codEnabled: true,
  });
  const [singlePinErrors, setSinglePinErrors] = useState<
    Partial<Record<keyof PincodeFormInput, string>>
  >({});
  const [savingPin, setSavingPin] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [bulkMode, setBulkMode] = useState(false);
  const [bulkRawText, setBulkRawText] = useState("");
  const [bulkZoneName, setBulkZoneName] = useState("Jaipur Urban Zone");
  const [bulkIsActive, setBulkIsActive] = useState(true);
  const [bulkCodEnabled, setBulkCodEnabled] = useState(true);
  const [savingBulk, setSavingBulk] = useState(false);

  const [testerPincode, setTesterPincode] = useState("302021");
  const [testingServiceability, setTestingServiceability] = useState(false);
  const [serviceabilityResult, setServiceabilityResult] = useState<ServiceabilityResult | null>(
    null,
  );
  const [serviceabilityError, setServiceabilityError] = useState<string | null>(null);

  const loadCities = useCallback(async () => {
    setLoadingCities(true);
    setCitiesError(null);
    try {
      const list = await fetchCities();
      const sorted = [...list].sort((a, b) => {
        const aLaunch = isLaunchCity(a) ? 0 : 1;
        const bLaunch = isLaunchCity(b) ? 0 : 1;
        if (aLaunch !== bLaunch) {
          return aLaunch - bLaunch;
        }
        return a.name.localeCompare(b.name);
      });
      setCities(sorted);
      setSelectedCityId((prev) => {
        if (prev && sorted.some((item) => item.id === prev)) {
          return prev;
        }
        return sorted[0]?.id ?? null;
      });
    } catch (err) {
      const message =
        err instanceof CitiesApiError ? err.message : "Failed to load configured cities.";
      setCitiesError(message);
    } finally {
      setLoadingCities(false);
    }
  }, []);

  useEffect(() => {
    void loadCities();
  }, [loadCities]);

  useEffect(() => {
    if (!selectedCityId) {
      return;
    }
    let cancelled = false;
    setLoadingPincodes(true);
    void fetchCityPincodes(selectedCityId)
      .then((items) => {
        if (cancelled) {
          return;
        }
        if (items.length > 0) {
          setPincodesByCity((prev) => ({
            ...prev,
            [selectedCityId]: items,
          }));
        }
      })
      .catch(() => {
        // Keep locally added PINs visible even if optional listing endpoint fails.
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPincodes(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCityId]);

  const selectedCity = useMemo(
    () => cities.find((city) => city.id === selectedCityId) ?? null,
    [cities, selectedCityId],
  );

  const selectedCityPincodes = useMemo(() => {
    if (!selectedCityId) {
      return [];
    }
    return pincodesByCity[selectedCityId] ?? [];
  }, [pincodesByCity, selectedCityId]);

  const filteredPincodes = useMemo(() => {
    const query = pincodeSearch.trim().toLowerCase();
    return selectedCityPincodes.filter((item) => {
      if (pincodeFilter === "ACTIVE" && !item.isActive) {
        return false;
      }
      if (pincodeFilter === "PAUSED" && item.isActive) {
        return false;
      }
      if (!query) {
        return true;
      }
      return item.pincode.includes(query) || item.zoneName.toLowerCase().includes(query);
    });
  }, [selectedCityPincodes, pincodeSearch, pincodeFilter]);

  const bulkPreview = useMemo(() => parseBulkPincodes(bulkRawText), [bulkRawText]);

  const handleCityNameChange = (name: string) => {
    setCityForm((prev) => ({
      ...prev,
      name,
      slug: slugEditedManually ? prev.slug : normalizeCitySlug(name),
    }));
  };

  const handleCreateCity = async (event: FormEvent) => {
    event.preventDefault();
    setCitySaveError(null);
    const validation = validateCityInput(cityForm);
    setCityFormErrors(validation.errors);
    if (!validation.valid) {
      return;
    }

    setSavingCity(true);
    try {
      const created = await createCity({
        name: cityForm.name.trim(),
        state: cityForm.state.trim(),
        slug: normalizeCitySlug(cityForm.slug),
        isActive: cityForm.isActive,
      });
      setCities((prev) => [...prev, created]);
      setSelectedCityId(created.id);
      setShowAddCityModal(false);
      setCityForm({ name: "", state: "", slug: "", isActive: true });
      setSlugEditedManually(false);
      setCityFormErrors({});
    } catch (err) {
      setCitySaveError(err instanceof CitiesApiError ? err.message : "Unable to create city.");
    } finally {
      setSavingCity(false);
    }
  };

  const mergeSavedPincodes = (cityId: string, incoming: AdminPincodeItem[]) => {
    setPincodesByCity((prev) => {
      const existing = prev[cityId] ?? [];
      const byPin = new Map<string, AdminPincodeItem>();
      for (const item of existing) {
        byPin.set(item.pincode, item);
      }
      for (const item of incoming) {
        byPin.set(item.pincode, item);
      }
      return {
        ...prev,
        [cityId]: Array.from(byPin.values()).sort((a, b) => a.pincode.localeCompare(b.pincode)),
      };
    });
  };

  const handleAddSinglePincode = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCityId) {
      return;
    }
    setPinFeedback(null);
    const validation = validatePincodeEntry(singlePinForm);
    setSinglePinErrors(validation.errors);
    if (!validation.valid) {
      return;
    }

    setSavingPin(true);
    try {
      const saved = await createPincode({
        pincode: singlePinForm.pincode.trim(),
        cityId: selectedCityId,
        zoneName: singlePinForm.zoneName.trim(),
        isActive: singlePinForm.isActive,
        codEnabled: singlePinForm.codEnabled,
      });
      mergeSavedPincodes(selectedCityId, [saved]);
      setSinglePinForm((prev) => ({
        ...prev,
        pincode: "",
        zoneName: "",
      }));
      setSinglePinErrors({});
      setPinFeedback({
        type: "success",
        message: `PIN ${saved.pincode} saved for ${selectedCity?.name ?? "city"}.`,
      });
    } catch (err) {
      setPinFeedback({
        type: "error",
        message: err instanceof CitiesApiError ? err.message : "Failed to add PIN code.",
      });
    } finally {
      setSavingPin(false);
    }
  };

  const handleBulkSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCityId) {
      return;
    }
    setPinFeedback(null);
    if (bulkPreview.valid.length === 0) {
      setPinFeedback({
        type: "error",
        message: "Enter at least one valid 6-digit Indian PIN code.",
      });
      return;
    }
    if (bulkZoneName.trim().length < 2) {
      setPinFeedback({
        type: "error",
        message: "Zone / area label must be at least 2 characters.",
      });
      return;
    }

    setSavingBulk(true);
    try {
      const summary = await createBulkPincodes(selectedCityId, bulkPreview.valid, {
        zoneName: bulkZoneName.trim(),
        isActive: bulkIsActive,
        codEnabled: bulkCodEnabled,
      });
      if (summary.created.length > 0) {
        mergeSavedPincodes(selectedCityId, summary.created);
      }
      if (summary.failed.length === 0) {
        setBulkRawText("");
        setPinFeedback({
          type: "success",
          message: `Added ${summary.created.length} PIN code(s) to ${selectedCity?.name ?? "city"}.`,
        });
      } else {
        setPinFeedback({
          type: "error",
          message: `Saved ${summary.created.length} PIN(s); ${summary.failed.length} failed (${summary.failed[0]?.pincode}: ${summary.failed[0]?.message}).`,
        });
      }
    } finally {
      setSavingBulk(false);
    }
  };

  const handleToggleLocalPinField = async (
    item: AdminPincodeItem,
    field: "isActive" | "codEnabled",
  ) => {
    if (!selectedCityId) {
      return;
    }
    const updatedPayload: AdminPincodeItem = {
      ...item,
      [field]: !item[field],
    };
    try {
      const saved = await createPincode({
        pincode: updatedPayload.pincode,
        cityId: selectedCityId,
        zoneName: updatedPayload.zoneName,
        isActive: updatedPayload.isActive,
        codEnabled: updatedPayload.codEnabled,
      });
      mergeSavedPincodes(selectedCityId, [saved]);
    } catch (err) {
      setPinFeedback({
        type: "error",
        message: err instanceof CitiesApiError ? err.message : "Could not update PIN code setting.",
      });
    }
  };

  const handleCheckServiceability = async (event: FormEvent) => {
    event.preventDefault();
    setServiceabilityError(null);
    setServiceabilityResult(null);
    if (!isValidIndianPincode(testerPincode)) {
      setServiceabilityError("Enter a valid 6-digit Indian PIN code (e.g. 302021).");
      return;
    }
    setTestingServiceability(true);
    try {
      const result = await checkServiceability(testerPincode);
      setServiceabilityResult(result);
    } catch (err) {
      setServiceabilityError(
        err instanceof CitiesApiError ? err.message : "Unable to check PIN serviceability.",
      );
    } finally {
      setTestingServiceability(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Cities &amp; Serviceable PIN Codes</h1>
          <p className="text-sm text-slate-600">
            Manage Jaipur launch coverage, multi-city expansion, and live PIN serviceability.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCities()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh Cities
          </button>
          <button
            type="button"
            onClick={() => {
              setCitySaveError(null);
              setShowAddCityModal(true);
            }}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + Add City
          </button>
        </div>
      </div>

      {/* Live Serviceability Tester Widget */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Live Serviceability Tester</h3>
            <p className="text-xs text-slate-500">
              Queries{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5">/api/v1/serviceability/check</code>{" "}
              in real time.
            </p>
          </div>
          <form
            onSubmit={(e) => void handleCheckServiceability(e)}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={testerPincode}
              onChange={(e) => setTesterPincode(e.target.value)}
              placeholder="e.g. 302021"
              aria-label="Test 6-digit PIN code"
              className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={testingServiceability}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {testingServiceability ? "Checking..." : "Check PIN"}
            </button>
          </form>
        </div>

        {serviceabilityError ? (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {serviceabilityError}
          </div>
        ) : null}

        {serviceabilityResult ? (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
              serviceabilityResult.serviceable
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">PIN {serviceabilityResult.pincode}:</span>
              <span>{serviceabilityResult.serviceable ? "Serviceable" : "Not Serviceable"}</span>
              {serviceabilityResult.cityName ? (
                <span>
                  • {serviceabilityResult.cityName}
                  {serviceabilityResult.state ? `, ${serviceabilityResult.state}` : ""}
                </span>
              ) : null}
              {serviceabilityResult.areaName ? (
                <span>• Zone: {serviceabilityResult.areaName}</span>
              ) : null}
            </div>
            <span className="font-medium">
              COD: {serviceabilityResult.codEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>
        ) : null}
      </section>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cities Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Configured Cities ({cities.length})
          </h3>

          {loadingCities ? (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ) : citiesError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <p>{citiesError}</p>
              <button
                type="button"
                onClick={() => void loadCities()}
                className="mt-2 font-semibold underline"
              >
                Retry
              </button>
            </div>
          ) : cities.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              No cities configured yet. Add Jaipur to get started.
            </p>
          ) : (
            <ul className="space-y-2">
              {cities.map((city) => {
                const isSelected = city.id === selectedCityId;
                const launchCity = isLaunchCity(city);
                const localPinCount =
                  pincodesByCity[city.id]?.filter((p) => p.isActive).length ??
                  city.activePincodeCount;

                return (
                  <li key={city.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedCityId(city.id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        isSelected
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{city.name}</span>
                        <div className="flex items-center gap-1.5">
                          {launchCity ? (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                isSelected
                                  ? "bg-amber-400 text-slate-950"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              Launch City #1
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              city.isActive
                                ? isSelected
                                  ? "bg-emerald-500/20 text-emerald-200"
                                  : "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {city.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`mt-1 flex items-center justify-between text-xs ${
                          isSelected ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        <span>
                          {city.state} • /{city.slug}
                        </span>
                        {localPinCount !== undefined ? (
                          <span>{localPinCount} active PINs</span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Serviceable PIN Codes Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-8">
          {!selectedCity ? (
            <div className="flex h-48 items-center justify-center text-sm text-slate-500">
              Select a city on the left to manage its serviceable PIN codes.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {selectedCity.name} Serviceable PIN Codes
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCity.state} • Slug: {selectedCity.slug}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkMode(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                      !bulkMode
                        ? "bg-slate-900 text-white"
                        : "border border-slate-300 text-slate-700"
                    }`}
                  >
                    Single PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkMode(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                      bulkMode
                        ? "bg-slate-900 text-white"
                        : "border border-slate-300 text-slate-700"
                    }`}
                  >
                    Bulk Paste PINs
                  </button>
                </div>
              </div>

              {pinFeedback ? (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    pinFeedback.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  {pinFeedback.message}
                </div>
              ) : null}

              {!bulkMode ? (
                <form
                  onSubmit={(e) => void handleAddSinglePincode(e)}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-12"
                >
                  <div className="md:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      6-Digit PIN
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={singlePinForm.pincode}
                      onChange={(e) =>
                        setSinglePinForm((prev) => ({
                          ...prev,
                          pincode: e.target.value,
                        }))
                      }
                      placeholder="302015"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    {singlePinErrors.pincode ? (
                      <p className="mt-1 text-[11px] text-rose-600">{singlePinErrors.pincode}</p>
                    ) : null}
                  </div>
                  <div className="md:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Zone / Locality Name
                    </label>
                    <input
                      type="text"
                      value={singlePinForm.zoneName}
                      onChange={(e) =>
                        setSinglePinForm((prev) => ({
                          ...prev,
                          zoneName: e.target.value,
                        }))
                      }
                      placeholder="Tonk Road / Lalkothi"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    {singlePinErrors.zoneName ? (
                      <p className="mt-1 text-[11px] text-rose-600">{singlePinErrors.zoneName}</p>
                    ) : null}
                  </div>
                  <div className="flex items-end gap-3 md:col-span-4">
                    <label className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={singlePinForm.codEnabled}
                        onChange={(e) =>
                          setSinglePinForm((prev) => ({
                            ...prev,
                            codEnabled: e.target.checked,
                          }))
                        }
                      />
                      COD
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={singlePinForm.isActive}
                        onChange={(e) =>
                          setSinglePinForm((prev) => ({
                            ...prev,
                            isActive: e.target.checked,
                          }))
                        }
                      />
                      Active
                    </label>
                    <button
                      type="submit"
                      disabled={savingPin}
                      className="ml-auto rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {savingPin ? "Saving..." : "Add PIN"}
                    </button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleBulkSave(e)}
                  className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Paste PIN codes (comma, space, or newline separated)
                    </label>
                    <textarea
                      rows={3}
                      value={bulkRawText}
                      onChange={(e) => setBulkRawText(e.target.value)}
                      placeholder="302001, 302015, 302021"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-medium text-emerald-700">
                      Valid: {bulkPreview.valid.length}
                    </span>
                    <span className="text-slate-600">
                      Duplicates removed: {bulkPreview.duplicatesRemoved}
                    </span>
                    {bulkPreview.invalid.length > 0 ? (
                      <span className="font-medium text-rose-700">
                        Invalid ({bulkPreview.invalid.length}):{" "}
                        {bulkPreview.invalid.slice(0, 5).join(", ")}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={bulkZoneName}
                      onChange={(e) => setBulkZoneName(e.target.value)}
                      placeholder="Zone label for batch"
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={bulkCodEnabled}
                        onChange={(e) => setBulkCodEnabled(e.target.checked)}
                      />
                      COD Enabled
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={bulkIsActive}
                        onChange={(e) => setBulkIsActive(e.target.checked)}
                      />
                      Active
                    </label>
                    <button
                      type="submit"
                      disabled={savingBulk || bulkPreview.valid.length === 0}
                      className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {savingBulk ? "Saving Batch..." : `Save ${bulkPreview.valid.length} PIN(s)`}
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="search"
                  value={pincodeSearch}
                  onChange={(e) => setPincodeSearch(e.target.value)}
                  placeholder="Filter by PIN or zone name..."
                  className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="flex items-center gap-1">
                  {(["ALL", "ACTIVE", "PAUSED"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setPincodeFilter(tab)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                        pincodeFilter === tab
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* PIN Codes Table */}
              {loadingPincodes && selectedCityPincodes.length === 0 ? (
                <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
              ) : filteredPincodes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  No PIN codes recorded in this session yet. Add a single PIN or bulk-paste PINs
                  above.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-semibold">PIN Code</th>
                        <th className="px-3 py-2 font-semibold">Zone / Area</th>
                        <th className="px-3 py-2 font-semibold">COD</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredPincodes.map((item) => (
                        <tr key={item.pincode}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            {item.pincode}
                            {isJaipurPincode(item.pincode) ? (
                              <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-amber-800">
                                Jaipur 302xxx
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-slate-700">{item.zoneName}</td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleLocalPinField(item, "codEnabled")}
                              className={`rounded-full px-2 py-0.5 font-medium ${
                                item.codEnabled
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {item.codEnabled ? "COD On" : "Prepaid Only"}
                            </button>
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleLocalPinField(item, "isActive")}
                              className={`rounded-full px-2 py-0.5 font-medium ${
                                item.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {item.isActive ? "Active" : "Paused"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Add City Modal */}
      {showAddCityModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add City"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Add Serviceable City</h3>
              <button
                type="button"
                onClick={() => setShowAddCityModal(false)}
                className="text-sm text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            {citySaveError ? (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {citySaveError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleCreateCity(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">City Name</label>
                <input
                  type="text"
                  value={cityForm.name}
                  onChange={(e) => handleCityNameChange(e.target.value)}
                  placeholder="Jaipur"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {cityFormErrors.name ? (
                  <p className="mt-1 text-xs text-rose-600">{cityFormErrors.name}</p>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">State</label>
                <input
                  type="text"
                  value={cityForm.state}
                  onChange={(e) => setCityForm((prev) => ({ ...prev, state: e.target.value }))}
                  placeholder="Rajasthan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {cityFormErrors.state ? (
                  <p className="mt-1 text-xs text-rose-600">{cityFormErrors.state}</p>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">URL Slug</label>
                <input
                  type="text"
                  value={cityForm.slug}
                  onChange={(e) => {
                    setSlugEditedManually(true);
                    setCityForm((prev) => ({ ...prev, slug: e.target.value }));
                  }}
                  placeholder="jaipur"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {cityFormErrors.slug ? (
                  <p className="mt-1 text-xs text-rose-600">{cityFormErrors.slug}</p>
                ) : null}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={cityForm.isActive}
                  onChange={(e) => setCityForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                Launch / Active immediately
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCityModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCity}
                  className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingCity ? "Creating..." : "Create City"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
