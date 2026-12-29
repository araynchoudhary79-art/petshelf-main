"use client";

import { SlidersHorizontal } from "lucide-react";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import {
  BRAND_OPTIONS,
  BREED_SIZE_OPTIONS,
  CATEGORY_OPTIONS,
  LIFE_STAGE_OPTIONS,
  SORT_OPTIONS,
  SPECIES_OPTIONS,
  type CatalogFilters,
  type CatalogSort,
} from "@/lib/catalog";

export interface CatalogFiltersProps {
  filters: CatalogFilters;
  locked?: { species?: string; category?: string } | undefined;
  activeFilterCount?: number;
  onChange: (patch: Partial<CatalogFilters>) => void;
  onReset: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

function FilterFields({
  filters,
  locked,
  onChange,
  onReset,
}: Pick<CatalogFiltersProps, "filters" | "locked" | "onChange" | "onReset">) {
  const minInr = filters.minPricePaise ? String(Math.round(filters.minPricePaise / 100)) : "";
  const maxInr = filters.maxPricePaise ? String(Math.round(filters.maxPricePaise / 100)) : "";

  return (
    <div className="space-y-4">
      <Select
        label="Sort by"
        value={filters.sort}
        onChange={(e) => onChange({ sort: e.target.value as CatalogSort, page: 1 })}
        options={[...SORT_OPTIONS]}
      />

      {!locked?.species ? (
        <Select
          label="Species"
          value={filters.species ?? ""}
          onChange={(e) => onChange({ species: e.target.value || undefined, page: 1 })}
          options={[{ value: "", label: "All species" }, ...SPECIES_OPTIONS]}
        />
      ) : null}

      {!locked?.category ? (
        <Select
          label="Category"
          value={filters.category ?? ""}
          onChange={(e) => onChange({ category: e.target.value || undefined, page: 1 })}
          options={[{ value: "", label: "All categories" }, ...CATEGORY_OPTIONS]}
        />
      ) : null}

      <Select
        label="Brand"
        value={filters.brand ?? ""}
        onChange={(e) => onChange({ brand: e.target.value || undefined, page: 1 })}
        options={[{ value: "", label: "All brands" }, ...BRAND_OPTIONS]}
      />

      <Select
        label="Life stage"
        value={filters.lifeStage ?? ""}
        onChange={(e) => onChange({ lifeStage: e.target.value || undefined, page: 1 })}
        options={[{ value: "", label: "All life stages" }, ...LIFE_STAGE_OPTIONS]}
      />

      <Select
        label="Breed size"
        value={filters.breedSize ?? ""}
        onChange={(e) => onChange({ breedSize: e.target.value || undefined, page: 1 })}
        options={[{ value: "", label: "All breed sizes" }, ...BREED_SIZE_OPTIONS]}
      />

      <div className="grid grid-cols-2 gap-2">
        <Input
          label="Min ₹"
          type="number"
          min={0}
          inputMode="numeric"
          placeholder="0"
          value={minInr}
          onChange={(e) => {
            const val = Number(e.target.value);
            onChange({
              minPricePaise: Number.isFinite(val) && val > 0 ? Math.round(val * 100) : undefined,
              page: 1,
            });
          }}
        />
        <Input
          label="Max ₹"
          type="number"
          min={0}
          inputMode="numeric"
          placeholder="5000"
          value={maxInr}
          onChange={(e) => {
            const val = Number(e.target.value);
            onChange({
              maxPricePaise: Number.isFinite(val) && val > 0 ? Math.round(val * 100) : undefined,
              page: 1,
            });
          }}
        />
      </div>

      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={Boolean(filters.inStock)}
          onChange={(e) => onChange({ inStock: e.target.checked ? true : undefined, page: 1 })}
          className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
        />
        <span>In stock only</span>
      </label>

      <Button variant="outline" size="sm" onClick={onReset} className="w-full">
        Reset filters
      </Button>
    </div>
  );
}

export function CatalogFiltersPanel({
  filters,
  locked,
  activeFilterCount = 0,
  onChange,
  onReset,
  mobileOpen,
  onMobileOpenChange,
}: CatalogFiltersProps) {
  return (
    <>
      <div className="lg:hidden">
        <Button
          variant="outline"
          leftIcon={<SlidersHorizontal className="h-4 w-4" />}
          onClick={() => onMobileOpenChange(true)}
        >
          <span>Filters</span>
          {activeFilterCount > 0 ? (
            <Badge variant="brand" size="sm" className="ml-1 px-1.5 py-0">
              {activeFilterCount}
            </Badge>
          ) : null}
        </Button>
      </div>

      <aside
        aria-label="Product filters"
        className="hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:block"
      >
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Filters</h2>
        <FilterFields filters={filters} locked={locked} onChange={onChange} onReset={onReset} />
      </aside>

      <Modal
        open={mobileOpen}
        onClose={() => onMobileOpenChange(false)}
        title="Filter products"
        size="sm"
        footer={
          <Button onClick={() => onMobileOpenChange(false)} className="w-full">
            Show results
          </Button>
        }
      >
        <div className="max-h-[65vh] overflow-y-auto pr-1">
          <FilterFields filters={filters} locked={locked} onChange={onChange} onReset={onReset} />
        </div>
      </Modal>
    </>
  );
}
