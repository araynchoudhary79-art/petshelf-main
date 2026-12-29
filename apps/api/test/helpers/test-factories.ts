import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export async function createTestCity(prisma: PrismaClient) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.city.create({
    data: {
      name: "Jaipur",
      slug: `jaipur-${suffix}`,
      state: "Rajasthan",
      isActive: true,
    },
  });
}

export async function createTestSeller(prisma: PrismaClient, cityId: string) {
  const suffix = randomUUID().slice(0, 8);
  const user = await prisma.user.create({
    data: {
      email: `seller-${suffix}@petshelf.test`,
      passwordHash: "argon2id-test-hash",
      fullName: `Test Seller ${suffix}`,
      role: "SELLER",
    },
  });

  const seller = await prisma.seller.create({
    data: {
      userId: user.id,
      businessName: `Paws Store ${suffix}`,
      slug: `paws-store-${suffix}`,
      kycStatus: "APPROVED",
      pickupAddress: "123 MI Road, Jaipur",
      pickupPincode: "302001",
      cityId,
      isActive: true,
    },
  });

  return { user, seller };
}

export async function createTestCategory(prisma: PrismaClient) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.category.create({
    data: {
      name: `Dog Food ${suffix}`,
      slug: `dog-food-${suffix}`,
      species: "DOG",
    },
  });
}

export async function createTestProductWithVariant(
  prisma: PrismaClient,
  input: {
    sellerId: string;
    categoryId: string;
    mrpPaise: bigint;
    pricePaise: bigint;
    stockQuantity: number;
    sku?: string;
  },
) {
  const suffix = randomUUID().slice(0, 8);
  const product = await prisma.product.create({
    data: {
      sellerId: input.sellerId,
      categoryId: input.categoryId,
      title: `Premium Kibble ${suffix}`,
      slug: `premium-kibble-${suffix}`,
      description: "Test product description",
      species: "DOG",
      status: "APPROVED",
      minPricePaise: input.pricePaise,
    },
  });

  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      sku: input.sku ?? `SKU-${suffix}`,
      variantName: "3 kg",
      mrpPaise: input.mrpPaise,
      pricePaise: input.pricePaise,
      stockQuantity: input.stockQuantity,
    },
  });

  return { product, variant };
}
