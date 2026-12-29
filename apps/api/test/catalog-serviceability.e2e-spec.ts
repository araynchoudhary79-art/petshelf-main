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
  error?: { code: string; message: string };
}

describe("Catalog & Serviceability HTTP E2E", () => {
  it("serves seeded Jaipur cities, serviceability, categories, and brands", async (t) => {
    const prisma = new PrismaClient();
    const reachable = await canConnectToPostgres(prisma);
    if (!reachable) {
      await prisma.$disconnect();
      t.skip(
        "PostgreSQL is unreachable locally (DATABASE_URL unset or DB offline); skipping catalog E2E test.",
      );
      return;
    }

    await runSeed(prisma);
    await prisma.$disconnect();

    const { AppModule } = await import("../src/app.module.js");
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api/v1", { exclude: ["health"] });
    await app.listen(0);
    const baseUrl = await app.getUrl();

    try {
      // GET /api/v1/cities
      const citiesRes = await fetch(`${baseUrl}/api/v1/cities`);
      assert.equal(citiesRes.status, 200);
      const citiesBody = (await citiesRes.json()) as Envelope<Array<{ slug: string }>>;
      assert.equal(citiesBody.success, true);
      assert.ok(citiesBody.data?.some((c) => c.slug === "jaipur"));

      // GET /api/v1/serviceability/check?pincode=302021
      const okPinRes = await fetch(`${baseUrl}/api/v1/serviceability/check?pincode=302021`);
      assert.equal(okPinRes.status, 200);
      const okPin = (await okPinRes.json()) as Envelope<{
        serviceable: boolean;
        codEnabled: boolean;
        areaName: string | null;
      }>;
      assert.equal(okPin.success, true);
      assert.equal(okPin.data?.serviceable, true);
      assert.equal(okPin.data?.codEnabled, true);
      assert.match(okPin.data?.areaName ?? "", /Vaishali Nagar/);

      // GET /api/v1/serviceability/check?pincode=302022 (COD disabled)
      const noCodRes = await fetch(`${baseUrl}/api/v1/serviceability/check?pincode=302022`);
      const noCod = (await noCodRes.json()) as Envelope<{
        serviceable: boolean;
        codEnabled: boolean;
      }>;
      assert.equal(noCod.data?.serviceable, true);
      assert.equal(noCod.data?.codEnabled, false);

      // GET /api/v1/serviceability/check?pincode=110001 (unserviceable)
      const missRes = await fetch(`${baseUrl}/api/v1/serviceability/check?pincode=110001`);
      const miss = (await missRes.json()) as Envelope<{ serviceable: boolean }>;
      assert.equal(missRes.status, 200);
      assert.equal(miss.data?.serviceable, false);

      // GET /api/v1/serviceability/check?pincode=12345 (400 validation error)
      const badRes = await fetch(`${baseUrl}/api/v1/serviceability/check?pincode=12345`);
      const bad = (await badRes.json()) as Envelope<unknown>;
      assert.equal(badRes.status, 400);
      assert.equal(bad.success, false);

      // GET /api/v1/categories?species=DOG
      const catRes = await fetch(`${baseUrl}/api/v1/categories?species=DOG`);
      const catBody = (await catRes.json()) as Envelope<
        Array<{ slug: string; children?: unknown[] }>
      >;
      assert.equal(catRes.status, 200);
      assert.ok(catBody.data && catBody.data.length > 0);
      assert.ok(catBody.data.some((c) => (c.children?.length ?? 0) > 0));

      // GET /api/v1/brands?species=DOG
      const brandRes = await fetch(`${baseUrl}/api/v1/brands?species=DOG`);
      const brandBody = (await brandRes.json()) as Envelope<Array<{ name: string }>>;
      assert.equal(brandRes.status, 200);
      const names = (brandBody.data ?? []).map((b) => b.name);
      assert.ok(names.length > 0);
      assert.deepEqual(
        names,
        [...names].sort((a, b) => a.localeCompare(b)),
      );
    } finally {
      await app.close();
    }
  });
});
