import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { paiseToRupees, type PetSpecies } from "@petshelf/shared-types";
import { describe, expect, it } from "vitest";
import {
  validateProductForm,
  type GstPercent,
  type ProductBreedSize,
  type ProductLifeStage,
} from "./product-validation";

interface SeedVariant {
  label: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stockCount: number;
  gstPercent: GstPercent;
}

interface SeedProduct {
  title: string;
  description: string;
  brand: string;
  category: string;
  species: PetSpecies;
  lifeStage: ProductLifeStage;
  breedSize: ProductBreedSize;
  isConsumable: boolean;
  consumableNotes: string;
  variants: SeedVariant[];
}

describe("jaipur-catalog-seed.json", () => {
  const seedPath = resolve(process.cwd(), "../../docker/jaipur-catalog-seed.json");
  const products = JSON.parse(readFileSync(seedPath, "utf8")) as SeedProduct[];

  it("contains at least 32 realistic multi-variant Jaipur pet products across all 5 species", () => {
    expect(products.length).toBeGreaterThanOrEqual(32);

    const speciesSet = new Set(products.map((p) => p.species));
    expect(speciesSet.has("DOG")).toBe(true);
    expect(speciesSet.has("CAT")).toBe(true);
    expect(speciesSet.has("BIRD")).toBe(true);
    expect(speciesSet.has("SMALL_PET")).toBe(true);
    expect(speciesSet.has("FISH")).toBe(true);
  });

  it("passes validateProductForm for every product and has zero duplicate SKUs", () => {
    const globalSkus = new Set<string>();
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const product of products) {
      expect(product.variants.length).toBeGreaterThanOrEqual(2);

      const validation = validateProductForm({
        title: product.title,
        description: product.description,
        brand: product.brand,
        category: product.category,
        species: product.species,
        lifeStage: product.lifeStage,
        breedSize: product.breedSize,
        isConsumable: product.isConsumable,
        consumableNotes: product.consumableNotes,
        variants: product.variants.map((v, idx) => ({
          id: `${product.title}-${idx}`,
          label: v.label,
          sku: v.sku,
          mrpRupees: String(paiseToRupees(v.mrpPaise)),
          sellingRupees: String(paiseToRupees(v.sellingPricePaise)),
          stockCount: String(v.stockCount),
          gstPercent: v.gstPercent,
        })),
      });

      expect(validation.valid).toBe(true);
      expect(validation.parsedVariants).toHaveLength(product.variants.length);

      for (const variant of product.variants) {
        const normalized = variant.sku.trim().toUpperCase();
        expect(globalSkus.has(normalized)).toBe(false);
        globalSkus.add(normalized);

        if (variant.stockCount === 0) outOfStockCount += 1;
        else if (variant.stockCount <= 5) lowStockCount += 1;
      }
    }

    expect(lowStockCount).toBeGreaterThan(0);
    expect(outOfStockCount).toBeGreaterThan(0);
  });
});
