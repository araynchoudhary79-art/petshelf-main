"use client";

import { type PetSpecies } from "@petshelf/shared-types";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createCategory,
  fetchCategories,
  normalizeSlug,
  updateCategory,
  validateCategoryInput,
  type AdminCategoryItem,
  type CategoryFormInput,
} from "../../_lib/taxonomy-api";

const ALL_SPECIES: readonly PetSpecies[] = ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET", "ALL"];

function emptyForm(): CategoryFormInput {
  return {
    name: "",
    slug: "",
    parentId: "",
    mappedSpecies: ["DOG"],
    isConsumable: false,
    returnWindowDays: "7",
    isActive: true,
  };
}

export function CategoriesClient() {
  const [categories, setCategories] = useState<AdminCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [speciesFilter, setSpeciesFilter] = useState<"ALL" | Exclude<PetSpecies, "ALL">>("ALL");
  const [consumableOnly, setConsumableOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCategoryItem | null>(null);
  const [form, setForm] = useState<CategoryFormInput>(emptyForm);
  const [slugEdited, setSlugEdited] = useState(false);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof CategoryFormInput, string>>>(
    {},
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await fetchCategories();
      setCategories(items);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load categories.");
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((cat) => {
      if (consumableOnly && !cat.isConsumable) return false;
      if (speciesFilter !== "ALL") {
        const mapped = cat.mappedSpecies ?? [cat.species];
        if (!mapped.includes(speciesFilter) && !mapped.includes("ALL")) return false;
      }
      if (!q) return true;
      return cat.name.toLowerCase().includes(q) || cat.slug.toLowerCase().includes(q);
    });
  }, [categories, search, speciesFilter, consumableOnly]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setSlugEdited(false);
    setFormErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  function openEdit(cat: AdminCategoryItem) {
    setEditing(cat);
    setForm({
      name: cat.name,
      slug: cat.slug,
      parentId: cat.parentId ?? "",
      mappedSpecies: cat.mappedSpecies?.length ? cat.mappedSpecies : [cat.species],
      isConsumable: cat.isConsumable,
      returnWindowDays: String(cat.returnWindowDays),
      isActive: cat.isActive,
    });
    setSlugEdited(true);
    setFormErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  function toggleSpecies(sp: PetSpecies) {
    setForm((prev) => {
      const exists = prev.mappedSpecies.includes(sp);
      const next = exists
        ? prev.mappedSpecies.filter((item) => item !== sp)
        : [...prev.mappedSpecies, sp];
      return { ...prev, mappedSpecies: next };
    });
  }

  async function handleSave() {
    setSubmitError(null);
    const check = validateCategoryInput(form);
    if (!check.valid) {
      setFormErrors(check.errors);
      return;
    }
    setFormErrors({});
    setSaving(true);
    try {
      if (editing) {
        await updateCategory(editing.id, {
          name: form.name.trim(),
          slug: check.normalizedSlug,
          parentId: form.parentId || null,
          mappedSpecies: form.mappedSpecies,
          isConsumable: form.isConsumable,
          returnWindowDays: check.returnWindowDays,
          isActive: form.isActive,
        });
      } else {
        await createCategory({
          name: form.name.trim(),
          slug: check.normalizedSlug,
          species: form.mappedSpecies[0] ?? "DOG",
          mappedSpecies: form.mappedSpecies,
          parentId: form.parentId || null,
          isConsumable: form.isConsumable,
          returnWindowDays: check.returnWindowDays,
          isActive: form.isActive,
        });
      }
      setModalOpen(false);
      await loadCategories();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save category.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Category Manager</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Configure pet taxonomy, species mapping, consumable flags, and return windows.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Add Category
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 pb-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search category name or slug..."
          aria-label="Search categories"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm sm:w-64"
        />

        <select
          aria-label="Filter by species"
          value={speciesFilter}
          onChange={(e) => setSpeciesFilter(e.target.value as "ALL" | Exclude<PetSpecies, "ALL">)}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="ALL">All Species</option>
          <option value="DOG">Dog</option>
          <option value="CAT">Cat</option>
          <option value="BIRD">Bird</option>
          <option value="SMALL_PET">Small Pet</option>
          <option value="FISH">Fish</option>
        </select>

        <label className="flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700">
          <input
            type="checkbox"
            checked={consumableOnly}
            onChange={(e) => setConsumableOnly(e.target.checked)}
          />
          Consumable only
        </label>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadCategories()}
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
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Species</th>
              <th className="px-4 py-3 font-medium">Policy</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading categories...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No categories match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((cat) => (
                <tr key={cat.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-neutral-900">{cat.name}</div>
                    <div className="font-mono text-xs text-neutral-500">{cat.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-700">
                    {(cat.mappedSpecies ?? [cat.species]).join(", ")}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-700">
                    <div>{cat.isConsumable ? "Consumable" : "Standard"}</div>
                    <div className="text-neutral-500">Return window: {cat.returnWindowDays}d</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        cat.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {cat.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(cat)}
                      className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold">
              {editing ? `Edit Category: ${editing.name}` : "Create Category"}
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="cat-name" className="block text-xs font-medium text-neutral-700">
                  Name
                </label>
                <input
                  id="cat-name"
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
                <label htmlFor="cat-slug" className="block text-xs font-medium text-neutral-700">
                  Slug
                </label>
                <input
                  id="cat-slug"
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
                <label htmlFor="cat-parent" className="block text-xs font-medium text-neutral-700">
                  Parent Category (Optional)
                </label>
                <select
                  id="cat-parent"
                  value={form.parentId}
                  onChange={(e) => setForm((p) => ({ ...p, parentId: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">None (Top-level)</option>
                  {categories
                    .filter((c) => c.id !== editing?.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-neutral-700">Mapped Species</span>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {ALL_SPECIES.map((sp) => (
                    <label key={sp} className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={form.mappedSpecies.includes(sp)}
                        onChange={() => toggleSpecies(sp)}
                      />
                      {sp}
                    </label>
                  ))}
                </div>
                {formErrors.mappedSpecies ? (
                  <p className="mt-1 text-xs text-red-600">{formErrors.mappedSpecies}</p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
                  <input
                    type="checkbox"
                    checked={form.isConsumable}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((p) => ({
                        ...p,
                        isConsumable: checked,
                        returnWindowDays: checked ? "0" : p.returnWindowDays,
                      }));
                    }}
                  />
                  Consumable Category
                </label>

                <div>
                  <label
                    htmlFor="cat-return"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Return Window (Days)
                  </label>
                  <input
                    id="cat-return"
                    type="number"
                    min={0}
                    max={365}
                    value={form.returnWindowDays}
                    onChange={(e) => setForm((p) => ({ ...p, returnWindowDays: e.target.value }))}
                    className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
                  />
                  {form.isConsumable && Number(form.returnWindowDays) > 0 ? (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Warning: Consumable categories normally default to 0 return days.
                    </p>
                  ) : null}
                  {formErrors.returnWindowDays ? (
                    <p className="mt-1 text-xs text-red-600">{formErrors.returnWindowDays}</p>
                  ) : null}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                Category Active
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
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Category"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
