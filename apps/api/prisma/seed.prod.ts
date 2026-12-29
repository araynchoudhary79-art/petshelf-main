import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { validateAllSeedData } from "./seed-data/index.js";

export interface ProdSeedSummary {
  cities: number;
  serviceablePincodes: number;
  categories: number;
  brands: number;
}

/**
 * Production-safe reference seed for PetShelf Jaipur launch.
 * Strictly excludes demo users, passwords, sellers, addresses, and sample products.
 */
export async function runProdSeed(
  prisma: PrismaClient = new PrismaClient(),
): Promise<ProdSeedSummary> {
  const { city, pincodes, categories, brands } = validateAllSeedData();
  const now = new Date();

  // Step 1 — Geography (Jaipur + 26 serviceable 302xxx PIN codes)
  await prisma.city.upsert({
    where: { slug: city.slug },
    update: { name: city.name, state: city.state, isActive: city.isActive },
    create: {
      id: city.id,
      name: city.name,
      state: city.state,
      slug: city.slug,
      isActive: city.isActive,
      launchDate: now,
    },
  });

  for (const pin of pincodes) {
    await prisma.serviceablePincode.upsert({
      where: { pincode: pin.pincode },
      update: {
        cityId: city.id,
        areaName: pin.zoneName,
        isServiceable: pin.isActive,
        defaultDeliverySpeed: "NEXT_DAY",
      },
      create: {
        pincode: pin.pincode,
        cityId: city.id,
        areaName: pin.zoneName,
        isServiceable: pin.isActive,
        defaultDeliverySpeed: "NEXT_DAY",
      },
    });
  }

  // Step 2 — Catalog Taxonomy (roots first, then child subcategories) & Brands
  const rootCategories = categories.filter((c) => c.parentSlug === null);
  const childCategories = categories.filter((c) => c.parentSlug !== null);
  const categoryIdBySlug = new Map<string, string>();

  for (const [idx, cat] of rootCategories.entries()) {
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        parentId: null,
        species: cat.species,
        sortOrder: idx,
        isActive: true,
      },
      create: {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        parentId: null,
        species: cat.species,
        sortOrder: idx,
        isActive: true,
      },
    });
    categoryIdBySlug.set(row.slug, row.id);
  }

  for (const [idx, cat] of childCategories.entries()) {
    const parentId = categoryIdBySlug.get(cat.parentSlug!);
    if (!parentId) {
      throw new Error(`Missing parent category for "${cat.slug}"`);
    }
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        parentId,
        species: cat.species,
        sortOrder: idx,
        isActive: true,
      },
      create: {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        parentId,
        species: cat.species,
        sortOrder: idx,
        isActive: true,
      },
    });
    categoryIdBySlug.set(row.slug, row.id);
  }

  for (const brand of brands) {
    await prisma.brand.upsert({
      where: { slug: brand.slug },
      update: { name: brand.name, isActive: true },
      create: { id: brand.id, name: brand.name, slug: brand.slug, isActive: true },
    });
  }

  const summary: ProdSeedSummary = {
    cities: 1,
    serviceablePincodes: pincodes.length,
    categories: categories.length,
    brands: brands.length,
  };

  console.log("\nPetShelf Production Reference Seed Summary:");
  console.table([
    { entity: "cities", upserted: summary.cities },
    { entity: "serviceable_pincodes", upserted: summary.serviceablePincodes },
    { entity: "categories", upserted: summary.categories },
    { entity: "brands", upserted: summary.brands },
  ]);

  return summary;
}

const isEntrypoint =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const client = new PrismaClient();
  runProdSeed(client)
    .catch((err: unknown) => {
      console.error("Production seed failed:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await client.$disconnect();
    });
}
