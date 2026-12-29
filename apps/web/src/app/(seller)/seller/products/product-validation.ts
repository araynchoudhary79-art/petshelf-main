import { rupeesToPaise, type PetSpecies } from "@petshelf/shared-types";

export type ProductLifeStage = "PUPPY_KITTEN" | "ADULT" | "SENIOR" | "ALL_STAGES";
export type ProductBreedSize = "ALL_BREEDS" | "TOY_SMALL" | "MEDIUM" | "LARGE_GIANT";

export const INDIAN_GST_SLABS = [0, 5, 12, 18, 28] as const;
export type GstPercent = (typeof INDIAN_GST_SLABS)[number];

export interface ProductVariantDraft {
  id: string;
  label: string;
  sku: string;
  mrpRupees: string;
  sellingRupees: string;
  stockCount: string;
  gstPercent: GstPercent;
}

export interface ProductFormInput {
  title: string;
  description: string;
  brand: string;
  category: string;
  species: PetSpecies;
  lifeStage: ProductLifeStage;
  breedSize: ProductBreedSize;
  isConsumable: boolean;
  consumableNotes: string;
  variants: ProductVariantDraft[];
}

export interface ParsedProductVariant {
  id: string;
  label: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stockCount: number;
  gstPercent: GstPercent;
}

export interface VariantFieldErrors {
  label?: string | undefined;
  sku?: string | undefined;
  mrpRupees?: string | undefined;
  sellingRupees?: string | undefined;
  stockCount?: string | undefined;
  gstPercent?: string | undefined;
}

export interface ProductValidationErrors {
  title?: string | undefined;
  description?: string | undefined;
  brand?: string | undefined;
  category?: string | undefined;
  consumableNotes?: string | undefined;
  variants?: string | undefined;
  variantErrors: Record<string, string>;
  variantFieldErrors?: Record<string, VariantFieldErrors> | undefined;
}

export function isValidGstSlab(value: number): value is GstPercent {
  return (INDIAN_GST_SLABS as readonly number[]).includes(value);
}

export function rupeesStringToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? "").padEnd(2, "0"));
  const paise = whole * 100 + frac;
  if (!Number.isSafeInteger(paise)) {
    return null;
  }
  // Cross-check via shared helper type contract
  return Number(rupeesToPaise(paise / 100));
}

export function validateProductForm(input: ProductFormInput): {
  valid: boolean;
  errors: ProductValidationErrors;
  parsedVariants: ParsedProductVariant[];
} {
  const errors: ProductValidationErrors = { variantErrors: {}, variantFieldErrors: {} };
  const parsedVariants: ParsedProductVariant[] = [];

  if (input.title.trim().length < 3) {
    errors.title = "Product title must be at least 3 characters.";
  }
  if (input.description.trim().length < 10) {
    errors.description = "Description must be at least 10 characters.";
  }
  if (input.brand.trim().length < 2) {
    errors.brand = "Brand is required.";
  }
  if (input.category.trim().length < 2) {
    errors.category = "Category is required.";
  }
  if (input.isConsumable && input.consumableNotes.trim().length < 5) {
    errors.consumableNotes =
      "Shelf-life, expiry, or ingredients notes are required for consumable items.";
  }

  if (input.variants.length === 0) {
    errors.variants = "At least one product variant is required.";
  } else {
    const seenSkus = new Set<string>();
    for (const v of input.variants) {
      const label = v.label.trim();
      const sku = v.sku.trim();
      const mrpPaise = rupeesStringToPaise(v.mrpRupees);
      const sellingPricePaise = rupeesStringToPaise(v.sellingRupees);
      const stockNum = Number(v.stockCount.trim());
      const fieldErrs: VariantFieldErrors = {};

      if (!label) {
        fieldErrs.label = "Variant label (e.g. 1.2 kg) is required.";
      }
      if (!sku) {
        fieldErrs.sku = "Variant SKU is required.";
      } else {
        const normalizedSku = sku.toUpperCase();
        if (seenSkus.has(normalizedSku)) {
          fieldErrs.sku = `Duplicate SKU "${sku}". Each variant must have a unique SKU.`;
        } else {
          seenSkus.add(normalizedSku);
        }
      }

      if (mrpPaise === null || mrpPaise <= 0) {
        fieldErrs.mrpRupees = "MRP must be a positive ₹ amount.";
      }
      if (sellingPricePaise === null || sellingPricePaise <= 0) {
        fieldErrs.sellingRupees = "Selling price must be a positive ₹ amount.";
      } else if (mrpPaise !== null && mrpPaise > 0 && sellingPricePaise > mrpPaise) {
        fieldErrs.sellingRupees = "Selling price cannot exceed MRP.";
      }
      if (!Number.isInteger(stockNum) || stockNum < 0) {
        fieldErrs.stockCount = "Stock count must be a non-negative integer.";
      }
      if (!isValidGstSlab(v.gstPercent)) {
        fieldErrs.gstPercent = "GST % must be one of 0, 5, 12, 18, or 28.";
      }

      const firstErr =
        fieldErrs.label ??
        fieldErrs.sku ??
        fieldErrs.mrpRupees ??
        fieldErrs.sellingRupees ??
        fieldErrs.stockCount ??
        fieldErrs.gstPercent;

      if (firstErr) {
        errors.variantErrors[v.id] = firstErr;
        if (errors.variantFieldErrors) {
          errors.variantFieldErrors[v.id] = fieldErrs;
        }
        continue;
      }

      parsedVariants.push({
        id: v.id,
        label,
        sku,
        mrpPaise: mrpPaise!,
        sellingPricePaise: sellingPricePaise!,
        stockCount: stockNum,
        gstPercent: v.gstPercent,
      });
    }
  }

  const hasFieldError = Boolean(
    errors.title ||
    errors.description ||
    errors.brand ||
    errors.category ||
    errors.consumableNotes ||
    errors.variants ||
    Object.keys(errors.variantErrors).length > 0,
  );

  return {
    valid: !hasFieldError,
    errors,
    parsedVariants,
  };
}
