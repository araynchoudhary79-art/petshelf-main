"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createBrand,
  fetchBrands,
  normalizeSlug,
  validateBrandInput,
  type AdminBrandItem,
  type BrandFormInput,
} from "../../_lib/taxonomy-api";

function emptyBrandForm(): BrandFormInput {
  return {
    name: "",
    slug: "",
    description: "",
    websiteUrl: "",
    logoUrl: "",
    isActive: true,
  };
}

export function BrandsClient() {
  const [brands, setBrands] = useState<AdminBrandItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<BrandFormInput>(emptyBrandForm);
  const [slugEdited, setSlugEdited] = useState(false);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof BrandFormInput, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadBrands = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await fetchBrands();
      setBrands(items);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load brands.");
      setBrands([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBrands();
  }, [loadBrands]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter((b) => {
      if (statusFilter === "ACTIVE" && !b.isActive) return false;
      if (statusFilter === "INACTIVE" && b.isActive) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q);
    });
  }, [brands, search, statusFilter]);

  function openCreate() {
    setForm(emptyBrandForm());
    setSlugEdited(false);
    setFormErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  async function handleSave() {
    setSubmitError(null);
    const check = validateBrandInput(form);
    if (!check.valid) {
      setFormErrors(check.errors);
      return;
    }
    setFormErrors({});
    setSaving(true);
    try {
      await createBrand({
        name: form.name.trim(),
        slug: check.normalizedSlug,
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        ...(form.websiteUrl.trim() ? { websiteUrl: form.websiteUrl.trim() } : {}),
        ...(form.logoUrl.trim() ? { logoUrl: form.logoUrl.trim() } : {}),
        isActive: form.isActive,
      });
      setModalOpen(false);
      await loadBrands();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to create brand.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Brand Manager</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage verified pet brands, slugs, and brand metadata.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Add Brand
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 pb-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search brand name or slug..."
          aria-label="Search brands"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm sm:w-64"
        />

        <select
          aria-label="Filter by brand status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadBrands()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Brand</th>
              <th className="px-4 py-3 font-medium">Website</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading brands...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No brands match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((brand) => (
                <tr key={brand.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {brand.logoUrl ? (
                        <img
                          src={brand.logoUrl}
                          alt={brand.name}
                          className="h-9 w-9 rounded border border-neutral-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded border border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-500">
                          {brand.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-medium text-neutral-900">{brand.name}</div>
                        <div className="font-mono text-xs text-neutral-500">{brand.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">{brand.websiteUrl ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        brand.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {brand.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold">Add Brand</h2>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="brand-name" className="block text-xs font-medium text-neutral-700">
                  Brand Name
                </label>
                <input
                  id="brand-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((p) => ({
                      ...p,
                      name,
                      slug: slugEdited ? p.slug : normalizeSlug(name),
                    }));
                  }}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
                {formErrors.name ? (
                  <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="brand-slug" className="block text-xs font-medium text-neutral-700">
                  Slug
                </label>
                <input
                  id="brand-slug"
                  type="text"
                  value={form.slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setForm((p) => ({ ...p, slug: e.target.value }));
                  }}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-sm"
                />
                {formErrors.slug ? (
                  <p className="mt-1 text-xs text-red-600">{formErrors.slug}</p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="brand-website"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Website URL (Optional)
                </label>
                <input
                  id="brand-website"
                  type="url"
                  value={form.websiteUrl}
                  onChange={(e) => setForm((p) => ({ ...p, websiteUrl: e.target.value }))}
                  placeholder="https://example.com"
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
                {formErrors.websiteUrl ? (
                  <p className="mt-1 text-xs text-red-600">{formErrors.websiteUrl}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="brand-logo" className="block text-xs font-medium text-neutral-700">
                  Logo URL (Optional)
                </label>
                <input
                  id="brand-logo"
                  type="url"
                  value={form.logoUrl}
                  onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                  placeholder="https://media.petshelf.in/..."
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="brand-desc" className="block text-xs font-medium text-neutral-700">
                  Description (Optional)
                </label>
                <textarea
                  id="brand-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                Brand Active
              </label>

              {submitError ? (
                <p role="alert" className="text-xs text-red-700">
                  {submitError}
                </p>
              ) : null}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Create Brand"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
