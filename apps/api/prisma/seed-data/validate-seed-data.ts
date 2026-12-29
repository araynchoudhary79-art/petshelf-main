import { z } from "zod";
import { PET_BRANDS } from "./brands.data.js";
import { JAIPUR_CITY, JAIPUR_SERVICEABLE_PINCODES } from "./jaipur-pincodes.data.js";
import { PET_CATEGORIES } from "./pet-taxonomy.data.js";

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case");

export const seedCitySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  state: z.string().min(1),
  slug: slugSchema,
  isActive: z.boolean(),
});

export const seedPincodeSchema = z.object({
  pincode: z.string().regex(/^302\d{3}$/, "Must be a valid 6-digit Jaipur 302xxx PIN code"),
  cityId: z.string().uuid(),
  citySlug: slugSchema,
  zoneName: z.string().min(1),
  isActive: z.boolean(),
  codEnabled: z.boolean(),
});

export const seedCategorySchema = z
  .object({
    id: z.string().uuid(),
    parentId: z.string().uuid().nullable(),
    parentSlug: slugSchema.nullable(),
    name: z.string().min(1),
    slug: slugSchema,
    species: z.enum(["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"]),
    returnWindowDays: z.number().int().positive(),
    isConsumable: z.boolean(),
  })
  .superRefine((cat, ctx) => {
    const expectedWindow = cat.isConsumable ? 2 : 7;
    if (cat.returnWindowDays !== expectedWindow) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["returnWindowDays"],
        message: `Expected returnWindowDays=${expectedWindow} when isConsumable=${String(cat.isConsumable)}`,
      });
    }
    if ((cat.parentId === null) !== (cat.parentSlug === null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["parentSlug"],
        message: "parentId and parentSlug must both be null or both be set",
      });
    }
  });

export const seedBrandSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  slug: slugSchema,
});

function assertUnique(values: readonly string[], label: string): void {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const v of values) {
    if (seen.has(v)) duplicates.add(v);
    seen.add(v);
  }
  if (duplicates.size > 0) {
    throw new Error(`Duplicate ${label}: ${Array.from(duplicates).join(", ")}`);
  }
}

export function validateAllSeedData() {
  const city = seedCitySchema.parse(JAIPUR_CITY);
  const pincodes = z.array(seedPincodeSchema).min(25).parse(JAIPUR_SERVICEABLE_PINCODES);
  const categories = z.array(seedCategorySchema).min(10).parse(PET_CATEGORIES);
  const brands = z.array(seedBrandSchema).min(12).max(15).parse(PET_BRANDS);

  assertUnique(pincodes.map((p) => p.pincode), "PIN codes");
  assertUnique(categories.map((c) => c.slug), "category slugs");
  assertUnique(categories.map((c) => c.id), "category IDs");
  assertUnique(brands.map((b) => b.slug), "brand slugs");
  assertUnique(brands.map((b) => b.id), "brand IDs");

  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
  for (const cat of categories) {
    if (cat.parentSlug !== null) {
      const parent = categoryBySlug.get(cat.parentSlug);
      if (!parent) {
        throw new Error(`Category "${cat.slug}" references missing parentSlug "${cat.parentSlug}"`);
      }
      if (parent.id !== cat.parentId) {
        throw new Error(`Category "${cat.slug}" parentId does not match parent "${parent.slug}"`);
      }
      if (parent.parentSlug !== null) {
        throw new Error(`Category "${cat.slug}" exceeds 2-level taxonomy depth`);
      }
    }
  }

  for (const pin of pincodes) {
    if (pin.cityId !== city.id || pin.citySlug !== city.slug) {
      throw new Error(`PIN "${pin.pincode}" does not reference city "${city.slug}"`);
    }
  }

  return { city, pincodes, categories, brands };
}
