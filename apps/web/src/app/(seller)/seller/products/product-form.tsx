"use client";

import { paiseToRupees, type PetSpecies } from "@petshelf/shared-types";
import { useRef, useState } from "react";
import {
  MAX_PRODUCT_IMAGES,
  hasPendingImageUploads,
  removeProductImageWithPrimaryFallback,
  reorderProductImages,
  triggerProductImageOptimization,
  uploadProductImage,
  type ImageOptimizationStatus,
  type UploadedProductImage,
} from "./product-image-upload";
import {
  INDIAN_GST_SLABS,
  validateProductForm,
  type GstPercent,
  type ProductBreedSize,
  type ProductFormInput,
  type ProductLifeStage,
  type ProductValidationErrors,
  type ProductVariantDraft,
} from "./product-validation";
import { saveSellerProduct, type SellerProductItem } from "./products-api";

interface ImageUploadSlot {
  id: string;
  file: File;
  progress: number;
  status: ImageOptimizationStatus;
  error?: string | undefined;
}

function makeEmptyVariant(): ProductVariantDraft {
  return {
    id: `tmp-${crypto.randomUUID()}`,
    label: "",
    sku: "",
    mrpRupees: "",
    sellingRupees: "",
    stockCount: "0",
    gstPercent: 18,
  };
}

function toInitialForm(editing: SellerProductItem | null): ProductFormInput {
  if (!editing) {
    return {
      title: "",
      description: "",
      brand: "",
      category: "",
      species: "DOG",
      lifeStage: "ADULT",
      breedSize: "ALL_BREEDS",
      isConsumable: false,
      consumableNotes: "",
      variants: [makeEmptyVariant()],
    };
  }
  return {
    title: editing.title,
    description: editing.description,
    brand: editing.brand,
    category: editing.category,
    species: editing.species,
    lifeStage: editing.lifeStage,
    breedSize: editing.breedSize,
    isConsumable: editing.isConsumable,
    consumableNotes: editing.consumableNotes ?? "",
    variants: editing.variants.map((v) => ({
      id: v.id,
      label: v.label,
      sku: v.sku,
      mrpRupees: String(paiseToRupees(v.mrpPaise)),
      sellingRupees: String(paiseToRupees(v.sellingPricePaise)),
      stockCount: String(v.stockCount),
      gstPercent: v.gstPercent,
    })),
  };
}

export function ProductForm({
  editing,
  onSaved,
  onCancel,
}: {
  editing: SellerProductItem | null;
  onSaved: (saved: SellerProductItem) => void;
  onCancel?: (() => void) | undefined;
}) {
  const [form, setForm] = useState<ProductFormInput>(() => toInitialForm(editing));
  const [errors, setErrors] = useState<ProductValidationErrors>({ variantErrors: {} });
  const [images, setImages] = useState<UploadedProductImage[]>(() => editing?.images ?? []);
  const [uploading, setUploading] = useState<ImageUploadSlot[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const abortMap = useRef<Record<string, AbortController>>({});

  async function handleFilesSelected(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) {
      const slotId = crypto.randomUUID();
      const controller = new AbortController();
      abortMap.current[slotId] = controller;

      setUploading((prev) => [...prev, { id: slotId, file, progress: 0, status: "UPLOADING" }]);

      try {
        const uploaded = await uploadProductImage({
          file,
          existingCount: images.length,
          productId: editing?.id,
          signal: controller.signal,
          onProgress: (pct) => {
            setUploading((prev) =>
              prev.map((slot) => (slot.id === slotId ? { ...slot, progress: pct } : slot)),
            );
          },
          onStatusChange: (status) => {
            setUploading((prev) =>
              prev.map((slot) => (slot.id === slotId ? { ...slot, status } : slot)),
            );
          },
        });

        setImages((prev) => {
          if (prev.length >= MAX_PRODUCT_IMAGES) return prev;
          const next = [
            ...prev,
            { ...uploaded, isPrimary: prev.length === 0, sortOrder: prev.length },
          ];
          return next.map((img, idx) => ({ ...img, sortOrder: idx }));
        });
        setUploading((prev) => prev.filter((slot) => slot.id !== slotId));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Upload failed.";
        setUploading((prev) =>
          prev.map((slot) => (slot.id === slotId ? { ...slot, error: msg } : slot)),
        );
      }
    }
  }

  async function handleRetryOptimization(img: UploadedProductImage) {
    setImages((prev) =>
      prev.map((item) =>
        item.objectKey === img.objectKey ? { ...item, status: "OPTIMIZING" } : item,
      ),
    );
    try {
      const opt = await triggerProductImageOptimization({
        objectKey: img.objectKey,
        contentType: img.contentType,
        productId: editing?.id,
      });
      setImages((prev) =>
        prev.map((item) =>
          item.objectKey === img.objectKey
            ? {
                ...item,
                status: "READY",
                optimizedKey: opt.optimizedKey,
                optimizedPublicUrl: opt.optimizedPublicUrl ?? undefined,
                publicUrl: opt.optimizedPublicUrl ?? item.publicUrl,
                optimizationError: undefined,
              }
            : item,
        ),
      );
    } catch (err) {
      setImages((prev) =>
        prev.map((item) =>
          item.objectKey === img.objectKey
            ? {
                ...item,
                status: "OPTIMIZATION_FAILED",
                optimizationError: err instanceof Error ? err.message : "Optimization failed.",
              }
            : item,
        ),
      );
    }
  }

  function cancelUploadingSlot(slotId: string) {
    abortMap.current[slotId]?.abort();
    setUploading((prev) => prev.filter((slot) => slot.id !== slotId));
  }

  function setPrimaryImage(objectKey: string) {
    setImages((prev) => prev.map((img) => ({ ...img, isPrimary: img.objectKey === objectKey })));
  }

  function removeImage(objectKey: string) {
    setImages((prev) => removeProductImageWithPrimaryFallback(prev, objectKey));
  }

  const uploadsInProgress = hasPendingImageUploads(uploading);

  async function handleSubmit(submitForReview: boolean) {
    setSaveError(null);
    if (uploadsInProgress) {
      setSaveError("Please wait for all product image uploads to finish before saving.");
      return;
    }
    const check = validateProductForm(form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({ variantErrors: {}, variantFieldErrors: {} });
    setSaving(true);
    try {
      const saved = await saveSellerProduct(editing?.id ?? null, {
        title: form.title.trim(),
        description: form.description.trim(),
        brand: form.brand.trim(),
        category: form.category.trim(),
        species: form.species,
        lifeStage: form.lifeStage,
        breedSize: form.breedSize,
        isConsumable: form.isConsumable,
        ...(form.isConsumable ? { consumableNotes: form.consumableNotes.trim() } : {}),
        images,
        variants: check.parsedVariants,
        submitForReview,
      });
      onSaved(saved);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save product.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="prod-title" className="block text-xs font-medium text-neutral-700">
            Product Title
          </label>
          <input
            id="prod-title"
            type="text"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "prod-title-err" : undefined}
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          {errors.title ? (
            <p id="prod-title-err" className="mt-1 text-xs text-red-600">
              {errors.title}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="prod-brand" className="block text-xs font-medium text-neutral-700">
            Brand
          </label>
          <input
            id="prod-brand"
            type="text"
            aria-invalid={Boolean(errors.brand)}
            aria-describedby={errors.brand ? "prod-brand-err" : undefined}
            value={form.brand}
            onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          {errors.brand ? (
            <p id="prod-brand-err" className="mt-1 text-xs text-red-600">
              {errors.brand}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="prod-category" className="block text-xs font-medium text-neutral-700">
            Category
          </label>
          <input
            id="prod-category"
            type="text"
            aria-invalid={Boolean(errors.category)}
            aria-describedby={errors.category ? "prod-category-err" : undefined}
            value={form.category}
            onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          {errors.category ? (
            <p id="prod-category-err" className="mt-1 text-xs text-red-600">
              {errors.category}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="prod-species" className="block text-xs font-medium text-neutral-700">
            Species
          </label>
          <select
            id="prod-species"
            value={form.species}
            onChange={(e) => setForm((p) => ({ ...p, species: e.target.value as PetSpecies }))}
            className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
          >
            <option value="DOG">Dog</option>
            <option value="CAT">Cat</option>
            <option value="BIRD">Bird</option>
            <option value="SMALL_PET">Small Pet</option>
            <option value="FISH">Fish</option>
            <option value="ALL">All Pets</option>
          </select>
        </div>

        <div>
          <label htmlFor="prod-lifestage" className="block text-xs font-medium text-neutral-700">
            Life Stage
          </label>
          <select
            id="prod-lifestage"
            value={form.lifeStage}
            onChange={(e) =>
              setForm((p) => ({ ...p, lifeStage: e.target.value as ProductLifeStage }))
            }
            className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
          >
            <option value="PUPPY_KITTEN">Puppy / Kitten</option>
            <option value="ADULT">Adult</option>
            <option value="SENIOR">Senior</option>
            <option value="ALL_STAGES">All Life Stages</option>
          </select>
        </div>

        <div>
          <label htmlFor="prod-breedsize" className="block text-xs font-medium text-neutral-700">
            Breed Size
          </label>
          <select
            id="prod-breedsize"
            value={form.breedSize}
            onChange={(e) =>
              setForm((p) => ({ ...p, breedSize: e.target.value as ProductBreedSize }))
            }
            className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL_BREEDS">All Breeds</option>
            <option value="TOY_SMALL">Toy / Small</option>
            <option value="MEDIUM">Medium</option>
            <option value="LARGE_GIANT">Large / Giant</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="prod-desc" className="block text-xs font-medium text-neutral-700">
            Description
          </label>
          <textarea
            id="prod-desc"
            rows={3}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "prod-desc-err" : undefined}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          {errors.description ? (
            <p id="prod-desc-err" className="mt-1 text-xs text-red-600">
              {errors.description}
            </p>
          ) : null}
        </div>
      </div>

      {/* Consumable Toggle */}
      <div className="rounded-md border border-neutral-200 p-3">
        <label className="flex items-center gap-2 text-xs font-medium text-neutral-800">
          <input
            type="checkbox"
            checked={form.isConsumable}
            onChange={(e) => setForm((p) => ({ ...p, isConsumable: e.target.checked }))}
          />
          Consumable item (pet food / treats / supplements)
        </label>
        {form.isConsumable ? (
          <div className="mt-2">
            <input
              id="prod-consumable-notes"
              type="text"
              aria-invalid={Boolean(errors.consumableNotes)}
              aria-describedby={errors.consumableNotes ? "prod-consumable-err" : undefined}
              value={form.consumableNotes}
              onChange={(e) => setForm((p) => ({ ...p, consumableNotes: e.target.value }))}
              placeholder="Shelf-life, expiry policy, or key ingredients..."
              className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
            />
            {errors.consumableNotes ? (
              <p id="prod-consumable-err" className="mt-1 text-xs text-red-600">
                {errors.consumableNotes}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Product Variants */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase text-neutral-500">Product Variants</h3>
          <button
            type="button"
            onClick={() =>
              setForm((p) => ({ ...p, variants: [...p.variants, makeEmptyVariant()] }))
            }
            className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
          >
            + Add Variant
          </button>
        </div>
        {errors.variants ? <p className="text-xs text-red-600">{errors.variants}</p> : null}

        <div className="space-y-2">
          {form.variants.map((variant) => {
            const vErr = errors.variantFieldErrors?.[variant.id];
            return (
              <div key={variant.id} className="rounded-md border border-neutral-200 p-3">
                <div className="grid gap-2 sm:grid-cols-7">
                  <div>
                    <input
                      type="text"
                      placeholder="Size (1.2 kg)"
                      aria-invalid={Boolean(vErr?.label)}
                      aria-describedby={vErr?.label ? `v-${variant.id}-label-err` : undefined}
                      value={variant.label}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id ? { ...v, label: e.target.value } : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    {vErr?.label ? (
                      <p
                        id={`v-${variant.id}-label-err`}
                        className="mt-0.5 text-[11px] text-red-600"
                      >
                        {vErr.label}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <input
                      type="text"
                      placeholder="SKU"
                      aria-invalid={Boolean(vErr?.sku)}
                      aria-describedby={vErr?.sku ? `v-${variant.id}-sku-err` : undefined}
                      value={variant.sku}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id ? { ...v, sku: e.target.value } : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    {vErr?.sku ? (
                      <p id={`v-${variant.id}-sku-err`} className="mt-0.5 text-[11px] text-red-600">
                        {vErr.sku}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="MRP ₹"
                      aria-invalid={Boolean(vErr?.mrpRupees)}
                      aria-describedby={vErr?.mrpRupees ? `v-${variant.id}-mrp-err` : undefined}
                      value={variant.mrpRupees}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id ? { ...v, mrpRupees: e.target.value } : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    {vErr?.mrpRupees ? (
                      <p id={`v-${variant.id}-mrp-err`} className="mt-0.5 text-[11px] text-red-600">
                        {vErr.mrpRupees}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Price ₹"
                      aria-invalid={Boolean(vErr?.sellingRupees)}
                      aria-describedby={
                        vErr?.sellingRupees ? `v-${variant.id}-sell-err` : undefined
                      }
                      value={variant.sellingRupees}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id ? { ...v, sellingRupees: e.target.value } : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    {vErr?.sellingRupees ? (
                      <p
                        id={`v-${variant.id}-sell-err`}
                        className="mt-0.5 text-[11px] text-red-600"
                      >
                        {vErr.sellingRupees}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Stock"
                      aria-invalid={Boolean(vErr?.stockCount)}
                      aria-describedby={vErr?.stockCount ? `v-${variant.id}-stock-err` : undefined}
                      value={variant.stockCount}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id ? { ...v, stockCount: e.target.value } : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    {vErr?.stockCount ? (
                      <p
                        id={`v-${variant.id}-stock-err`}
                        className="mt-0.5 text-[11px] text-red-600"
                      >
                        {vErr.stockCount}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <select
                      aria-label="GST percent"
                      aria-invalid={Boolean(vErr?.gstPercent)}
                      aria-describedby={vErr?.gstPercent ? `v-${variant.id}-gst-err` : undefined}
                      value={variant.gstPercent}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          variants: p.variants.map((v) =>
                            v.id === variant.id
                              ? { ...v, gstPercent: Number(e.target.value) as GstPercent }
                              : v,
                          ),
                        }))
                      }
                      className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
                    >
                      {INDIAN_GST_SLABS.map((slab) => (
                        <option key={slab} value={slab}>
                          GST {slab}%
                        </option>
                      ))}
                    </select>
                    {vErr?.gstPercent ? (
                      <p id={`v-${variant.id}-gst-err`} className="mt-0.5 text-[11px] text-red-600">
                        {vErr.gstPercent}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={form.variants.length <= 1}
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        variants: p.variants.filter((v) => v.id !== variant.id),
                      }))
                    }
                    className="self-start rounded border border-red-200 px-2 py-1 text-xs text-red-700 disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Image Uploader */}
      <div className="space-y-3 rounded-md border border-neutral-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase text-neutral-500">
              Product Images ({images.length}/{MAX_PRODUCT_IMAGES})
            </h3>
            <p className="text-xs text-neutral-500">
              JPEG, PNG, or WebP up to 5 MB. Drag cards or use arrows to reorder.
            </p>
          </div>
          <label className="cursor-pointer rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-100">
            Upload Images
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
          </label>
        </div>

        {uploading.map((slot) => (
          <div key={slot.id} className="rounded border border-neutral-200 p-2 text-xs">
            <div className="flex items-center justify-between">
              <span>
                {slot.file.name} (
                {slot.status === "OPTIMIZING" ? "Optimizing WebP..." : `${slot.progress}%`})
              </span>
              <button
                type="button"
                onClick={() => cancelUploadingSlot(slot.id)}
                className="text-red-700 underline"
              >
                {slot.error ? "Dismiss" : "Cancel"}
              </button>
            </div>
            {slot.error ? (
              <p className="mt-1 text-red-600">{slot.error}</p>
            ) : (
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-neutral-200">
                <div className="h-full bg-neutral-900" style={{ width: `${slot.progress}%` }} />
              </div>
            )}
          </div>
        ))}

        {images.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-3">
            {images.map((img, idx) => (
              <div
                key={img.objectKey}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) {
                    setImages((prev) => reorderProductImages(prev, dragIndex, idx));
                    setDragIndex(null);
                  }
                }}
                className="flex cursor-grab flex-col justify-between rounded border border-neutral-200 p-2 text-xs"
              >
                <img
                  src={img.optimizedPublicUrl ?? img.publicUrl}
                  alt={img.fileName}
                  className="h-24 w-full rounded object-cover"
                />
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500">Order #{img.sortOrder + 1}</span>
                  <span
                    className={
                      img.status === "READY"
                        ? "text-emerald-700"
                        : img.status === "OPTIMIZATION_FAILED"
                          ? "text-red-700"
                          : "text-amber-700"
                    }
                  >
                    {img.status === "READY"
                      ? "WebP Ready"
                      : img.status === "OPTIMIZING"
                        ? "Optimizing..."
                        : "Opt Failed"}
                  </span>
                </div>
                {img.status === "OPTIMIZATION_FAILED" ? (
                  <button
                    type="button"
                    onClick={() => void handleRetryOptimization(img)}
                    className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                  >
                    Retry WebP Optimization
                  </button>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setPrimaryImage(img.objectKey)}
                    className={`rounded px-1.5 py-0.5 ${
                      img.isPrimary
                        ? "bg-neutral-900 text-white"
                        : "border border-neutral-300 text-neutral-700"
                    }`}
                  >
                    {img.isPrimary ? "Primary" : "Set Primary"}
                  </button>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setImages((prev) => reorderProductImages(prev, idx, idx - 1))}
                      disabled={idx === 0}
                      className="rounded border border-neutral-300 px-1.5 py-0.5 disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => reorderProductImages(prev, idx, idx + 1))}
                      disabled={idx === images.length - 1}
                      className="rounded border border-neutral-300 px-1.5 py-0.5 disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeImage(img.objectKey)}
                      className="rounded border border-red-200 px-1.5 py-0.5 text-red-700"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {saveError ? (
        <p role="alert" className="text-xs text-red-700">
          {saveError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-neutral-200 pt-4">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Cancel
          </button>
        ) : null}
        <button
          type="button"
          disabled={saving || uploadsInProgress}
          onClick={() => void handleSubmit(false)}
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-100 disabled:opacity-50"
        >
          Save Draft
        </button>
        <button
          type="button"
          disabled={saving || uploadsInProgress}
          onClick={() => void handleSubmit(true)}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {saving
            ? "Saving..."
            : uploadsInProgress
              ? "Waiting for uploads..."
              : "Save & Submit for Review"}
        </button>
      </div>
    </div>
  );
}
