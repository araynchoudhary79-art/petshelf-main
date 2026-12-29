import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { runSeed } from "../prisma/seed.js";

async function canConnectToPostgres(prisma: PrismaClient): Promise<boolean> {
  if (!process.env.DATABASE_URL) {
    return false;
  }
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
}

describe("Catalog Discovery, Search & PDP (E2E)", () => {
  it("scopes products by Jaipur pincode, runs FTS search, and serves PDP with serviceability", async (t) => {
    const prisma = new PrismaClient();
    const reachable = await canConnectToPostgres(prisma);
    if (!reachable) {
      await prisma.$disconnect();
      t.skip(
        "PostgreSQL is unreachable locally (DATABASE_URL unset or DB offline); skipping catalog search/PDP E2E test.",
      );
      return;
    }

    await runSeed(prisma);
    const { AppModule } = await import("../src/app.module.js");
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api/v1", { exclude: ["health"] });
    await app.listen(0);
    const baseUrl = await app.getUrl();

    try {
      // 302021 (Vaishali Nagar) served only by Seller 1 (Jaipur Pet World)
      const pin21Res = await fetch(`${baseUrl}/api/v1/products?pincode=302021`);
      assert.equal(pin21Res.status, 200);
      const pin21 = (await pin21Res.json()) as Envelope<
        Array<{ seller: { storeName: string }; slug: string }>
      >;
      assert.equal(pin21.success, true);
      assert.ok((pin21.data?.length ?? 0) > 0);
      assert.ok(pin21.data?.every((p) => p.seller.storeName.includes("Jaipur Pet World")));

      // 302017 (Malviya Nagar) served by both Seller 1 and Seller 2
      const pin17Res = await fetch(`${baseUrl}/api/v1/products?pincode=302017`);
      const pin17 = (await pin17Res.json()) as Envelope<Array<{ seller: { storeName: string } }>>;
      const stores = new Set((pin17.data ?? []).map((p) => p.seller.storeName));
      assert.ok(stores.size >= 2);

      // FTS search with species filter
      const searchRes = await fetch(`${baseUrl}/api/v1/products?q=royal+canin&species=DOG`);
      assert.equal(searchRes.status, 200);
      const searchBody = (await searchRes.json()) as Envelope<Array<{ slug: string }>>;
      assert.ok(searchBody.data?.some((p) => p.slug === "royal-canin-maxi-adult-dry-dog-food"));

      // PDP with serviceability
      const pdpRes = await fetch(
        `${baseUrl}/api/v1/products/royal-canin-maxi-adult-dry-dog-food?pincode=302021`,
      );
      assert.equal(pdpRes.status, 200);
      const pdp = (await pdpRes.json()) as Envelope<{
        variants: unknown[];
        serviceability: { isServiceableForLocation: boolean };
      }>;
      assert.ok((pdp.data?.variants.length ?? 0) >= 2);
      assert.equal(pdp.data?.serviceability.isServiceableForLocation, true);

      // Missing / non-approved slug returns 404
      const missingRes = await fetch(`${baseUrl}/api/v1/products/non-existent-draft-product`);
      assert.equal(missingRes.status, 404);
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});
