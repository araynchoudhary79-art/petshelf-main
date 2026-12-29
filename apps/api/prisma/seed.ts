import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import {
  DEMO_CUSTOMER_ADDRESSES,
  DEMO_PRODUCTS,
  DEMO_SELLERS,
  DEMO_USERS,
  computeMinPricePaise,
  validateAllSeedData,
} from "./seed-data/index.js";

const DEFAULT_DEMO_PASSWORD = "PetShelf@Demo2026";

export async function runSeed(prisma: PrismaClient = new PrismaClient()): Promise<void> {
  const { city, pincodes, categories, brands } = validateAllSeedData();
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? DEFAULT_DEMO_PASSWORD;
  const passwordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });
  const now = new Date();

  // Step 1 — Geography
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

  const pincodeIdByCode = new Map<string, string>();
  for (const pin of pincodes) {
    const row = await prisma.serviceablePincode.upsert({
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
    pincodeIdByCode.set(row.pincode, row.id);
  }

  // Step 2 — Catalog Taxonomy (roots first, then children) & Brands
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
    if (!parentId) throw new Error(`Missing parent category for "${cat.slug}"`);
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

  const brandIdBySlug = new Map<string, string>();
  for (const brand of brands) {
    const row = await prisma.brand.upsert({
      where: { slug: brand.slug },
      update: { name: brand.name, isActive: true },
      create: { id: brand.id, name: brand.name, slug: brand.slug, isActive: true },
    });
    brandIdBySlug.set(row.slug, row.id);
  }

  // Step 3 — Demo Users, Sellers, Service Areas & Customer Addresses
  for (const user of DEMO_USERS) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
      },
      create: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        passwordHash,
        fullName: user.fullName,
        role: user.role,
        isActive: user.isActive,
        emailVerifiedAt: now,
      },
    });
  }

  const sellerIdBySlug = new Map<string, string>();
  let serviceAreaCount = 0;

  for (const seller of DEMO_SELLERS) {
    const row = await prisma.seller.upsert({
      where: { slug: seller.slug },
      update: {
        businessName: seller.businessName,
        gstin: seller.gstin,
        kycStatus: seller.kycStatus,
        commissionBps: seller.commissionBps,
        pickupAddress: seller.pickupAddress,
        pickupPincode: seller.pickupPincode,
        cityId: city.id,
        isActive: seller.isActive,
        approvedAt: seller.kycStatus === "APPROVED" ? now : null,
      },
      create: {
        id: seller.id,
        userId: seller.userId,
        businessName: seller.businessName,
        slug: seller.slug,
        gstin: seller.gstin,
        kycStatus: seller.kycStatus,
        commissionBps: seller.commissionBps,
        pickupAddress: seller.pickupAddress,
        pickupPincode: seller.pickupPincode,
        cityId: city.id,
        isActive: seller.isActive,
        approvedAt: seller.kycStatus === "APPROVED" ? now : null,
      },
    });
    sellerIdBySlug.set(row.slug, row.id);

    const targetPins =
      seller.servicePincodes === "ALL_JAIPUR"
        ? Array.from(pincodeIdByCode.keys())
        : seller.servicePincodes;

    for (const code of targetPins) {
      const pincodeId = pincodeIdByCode.get(code);
      if (!pincodeId) throw new Error(`Missing serviceable pincode "${code}"`);
      await prisma.sellerServiceArea.upsert({
        where: { sellerId_pincodeId: { sellerId: row.id, pincodeId } },
        update: {
          deliveryFeePaise: seller.deliveryFeePaise,
          freeDeliveryAbovePaise: seller.freeDeliveryAbovePaise,
          deliverySpeed: "NEXT_DAY",
          isActive: true,
        },
        create: {
          sellerId: row.id,
          pincodeId,
          deliveryFeePaise: seller.deliveryFeePaise,
          freeDeliveryAbovePaise: seller.freeDeliveryAbovePaise,
          deliverySpeed: "NEXT_DAY",
          isActive: true,
        },
      });
      serviceAreaCount++;
    }
  }

  for (const addr of DEMO_CUSTOMER_ADDRESSES) {
    await prisma.address.upsert({
      where: { id: addr.id },
      update: {
        label: addr.label,
        recipientName: addr.recipientName,
        recipientPhone: addr.recipientPhone,
        line1: addr.line1,
        line2: addr.line2,
        landmark: addr.landmark,
        cityId: city.id,
        pincode: addr.pincode,
        isDefault: addr.isDefault,
      },
      create: {
        id: addr.id,
        userId: addr.userId,
        label: addr.label,
        recipientName: addr.recipientName,
        recipientPhone: addr.recipientPhone,
        line1: addr.line1,
        line2: addr.line2,
        landmark: addr.landmark,
        cityId: city.id,
        pincode: addr.pincode,
        isDefault: addr.isDefault,
      },
    });
  }

  // Step 4 — Multi-Variant Sample Catalog
  let variantCount = 0;
  for (const product of DEMO_PRODUCTS) {
    const sellerId = sellerIdBySlug.get(product.sellerSlug);
    const categoryId = categoryIdBySlug.get(product.categorySlug);
    const brandId = brandIdBySlug.get(product.brandSlug);
    if (!sellerId || !categoryId || !brandId) {
      throw new Error(`Invalid relation reference on product "${product.slug}"`);
    }

    const minPricePaise = computeMinPricePaise(product.variants);
    const productRow = await prisma.product.upsert({
      where: { slug: product.slug },
      update: {
        sellerId,
        categoryId,
        brandId,
        title: product.title,
        description: product.description,
        species: product.species,
        status: "APPROVED",
        minPricePaise,
      },
      create: {
        id: product.id,
        sellerId,
        categoryId,
        brandId,
        title: product.title,
        slug: product.slug,
        description: product.description,
        species: product.species,
        status: "APPROVED",
        minPricePaise,
      },
    });

    for (const v of product.variants) {
      await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: {
          productId: productRow.id,
          variantName: v.variantName,
          attributes: v.attributes,
          mrpPaise: v.mrpPaise,
          pricePaise: v.pricePaise,
          stockQuantity: v.stockQuantity,
          weightGrams: v.weightGrams,
          isActive: true,
        },
        create: {
          id: v.id,
          productId: productRow.id,
          sku: v.sku,
          variantName: v.variantName,
          attributes: v.attributes,
          mrpPaise: v.mrpPaise,
          pricePaise: v.pricePaise,
          stockQuantity: v.stockQuantity,
          weightGrams: v.weightGrams,
          isActive: true,
        },
      });
      variantCount++;
    }
  }

  console.log("\nPetShelf Seed Summary:");
  console.table([
    { entity: "cities", upserted: 1 },
    { entity: "serviceable_pincodes", upserted: pincodes.length },
    { entity: "categories", upserted: categories.length },
    { entity: "brands", upserted: brands.length },
    { entity: "users", upserted: DEMO_USERS.length },
    { entity: "sellers", upserted: DEMO_SELLERS.length },
    { entity: "seller_service_areas", upserted: serviceAreaCount },
    { entity: "addresses", upserted: DEMO_CUSTOMER_ADDRESSES.length },
    { entity: "products", upserted: DEMO_PRODUCTS.length },
    { entity: "product_variants", upserted: variantCount },
  ]);

  if (process.env.NODE_ENV !== "production") {
    console.log("Local demo accounts (password from SEED_DEMO_PASSWORD or default):");
    for (const user of DEMO_USERS) {
      console.log(`  - [${user.role}] ${user.email}`);
    }
    console.log(`  Password: ${demoPassword}\n`);
  }
}

const isEntrypoint =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const client = new PrismaClient();
  runSeed(client)
    .catch((err: unknown) => {
      console.error("Seed failed:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await client.$disconnect();
    });
}
