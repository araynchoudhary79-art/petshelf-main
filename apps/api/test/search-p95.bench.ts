import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { PrismaService } from "../src/infra/prisma.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import { setupPostgresTestHarness } from "./helpers/postgres-test-harness.js";
import { createTestCategory, createTestCity, createTestSeller } from "./helpers/test-factories.js";

const SKU_COUNT = 5000;
const WARMUP_RUNS = 5;
const MEASURED_RUNS = 30;
const P95_BUDGET_MS = 300;
const JAIPUR_PIN = "302001";

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, rank))] ?? 0;
}

function startDisposableRedis(): { id: string; url: string } {
  const id = execFileSync(
    "docker",
    ["run", "-d", "--rm", "-p", "127.0.0.1::6379", "redis:7-alpine"],
    { encoding: "utf8" },
  ).trim();
  const portLine = execFileSync("docker", ["port", id, "6379/tcp"], { encoding: "utf8" })
    .split(/\r?\n/)[0]
    ?.trim();
  const port = portLine?.split(":").pop();
  if (!port || !/^\d+$/.test(port)) {
    execFileSync("docker", ["rm", "-f", id]);
    throw new Error(`Failed to resolve ephemeral Redis port from "${portLine ?? ""}"`);
  }
  for (let i = 0; i < 30; i++) {
    try {
      if (
        execFileSync("docker", ["exec", id, "redis-cli", "ping"], { encoding: "utf8" }).trim() ===
        "PONG"
      ) {
        break;
      }
    } catch {
      // Wait for Redis readiness
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  return { id, url: `redis://127.0.0.1:${port}` };
}

function formatStats(label: string, samples: number[]): { p95: number } {
  const sorted = [...samples].sort((a, b) => a - b);
  const min = sorted[0] ?? 0;
  const p50 = percentile(sorted, 50);
  const p95 = percentile(sorted, 95);
  const p99 = percentile(sorted, 99);
  const max = sorted[sorted.length - 1] ?? 0;
  console.log(label);
  console.log(
    `  min=${min.toFixed(2)}ms  p50=${p50.toFixed(2)}ms  p95=${p95.toFixed(2)}ms  p99=${p99.toFixed(2)}ms  max=${max.toFixed(2)}ms`,
  );
  return { p95 };
}

async function runBenchmark(): Promise<void> {
  const harness = await setupPostgresTestHarness();
  const redis = startDisposableRedis();
  let app: INestApplication | undefined;

  try {
    process.env.NODE_ENV = "test";
    process.env.PORT = "4000";
    process.env.DATABASE_URL = harness.databaseUrl;
    process.env.REDIS_URL = redis.url;
    process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
    process.env.JWT_ACCESS_SECRET = "search_bench_access_secret_more_than_32_chars_0001";
    process.env.JWT_REFRESH_SECRET = "search_bench_refresh_secret_more_than_32_chars_0002";
    process.env.ENCRYPTION_KEY_HEX =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    const { AppModule } = await import("../src/app.module.js");
    app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix("api/v1", { exclude: ["health"] });
    await app.listen(0, "127.0.0.1");

    const addr = app.getHttpServer().address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const prisma = app.get(PrismaService);
    const tokenService = app.get(TokenService);

    const city = await createTestCity(prisma);
    const pin = await prisma.serviceablePincode.create({
      data: {
        pincode: JAIPUR_PIN,
        cityId: city.id,
        areaName: "Pink City",
        isServiceable: true,
      },
    });
    const seller = await createTestSeller(prisma, city.id);
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: seller.seller.id,
        pincodeId: pin.id,
        deliveryFeePaise: 4000n,
        isActive: true,
      },
    });
    const category = await createTestCategory(prisma);

    const brands = [
      "Royal Canin",
      "Pedigree",
      "Drools",
      "Whiskas",
      "Farmina",
      "Acana",
      "Orijen",
      "Sheba",
      "Me-O",
      "Trixie",
    ];
    const speciesList = ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"] as const;
    const itemTypes = [
      "Adult Dry Food",
      "Puppy Kibble",
      "Gravy Pouch",
      "Dental Chews",
      "Interactive Toy",
      "Grooming Shampoo",
      "Flea Collar",
      "Training Treats",
      "Steel Bowl",
      "Orthopedic Bed",
    ];

    const productRows = Array.from({ length: SKU_COUNT }, (_, idx) => {
      const brand = brands[idx % brands.length]!;
      const itemType = itemTypes[Math.floor(idx / 10) % itemTypes.length]!;
      const species = speciesList[idx % speciesList.length]!;
      const pricePaise = BigInt(25000 + (idx % 200) * 1500);
      return {
        id: randomUUID(),
        sellerId: seller.seller.id,
        categoryId: category.id,
        title: `${brand} ${itemType} Variant ${idx}`,
        slug: `bench-sku-${idx}`,
        description: `Quality ${species.toLowerCase()} ${itemType.toLowerCase()} by ${brand} stocked in Jaipur PIN ${JAIPUR_PIN}.`,
        species,
        status: "APPROVED" as const,
        minPricePaise: pricePaise,
      };
    });

    const variantRows = productRows.map((p, idx) => ({
      productId: p.id,
      sku: `BENCH-SKU-${String(idx).padStart(5, "0")}`,
      variantName: "Standard Pack",
      mrpPaise: p.minPricePaise + 10000n,
      pricePaise: p.minPricePaise,
      stockQuantity: 25,
      isActive: true,
    }));

    const seedStart = performance.now();
    await prisma.product.createMany({ data: productRows });
    await prisma.productVariant.createMany({ data: variantRows });
    await prisma.$executeRawUnsafe("ANALYZE products;");
    await prisma.$executeRawUnsafe("ANALYZE product_variants;");
    console.log(
      `Seeded ${SKU_COUNT} Jaipur SKUs + ANALYZE in ${(performance.now() - seedStart).toFixed(0)}ms`,
    );

    // Run EXPLAIN (ANALYZE, BUFFERS) on the exact PostgresSearchService FTS query
    const explainRows = await prisma.$queryRawUnsafe<Array<{ "QUERY PLAN": string }>>(`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT p.id
      FROM products p
      JOIN sellers s ON s.id = p.seller_id
      WHERE p.status = 'APPROVED'
        AND s.kyc_status = 'APPROVED'
        AND s.is_active = true
        AND (
          to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.description, '')) @@ websearch_to_tsquery('english', 'orijen orthopedic')
          OR p.title ILIKE '%orijen orthopedic%'
          OR similarity(p.title, 'orijen orthopedic') >= 0.25
        )
      ORDER BY ts_rank(to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.description, '')), websearch_to_tsquery('english', 'orijen orthopedic')) DESC,
               similarity(p.title, 'orijen orthopedic') DESC,
               p.avg_rating DESC
      LIMIT 20 OFFSET 0;
    `);
    console.log("\n=== EXPLAIN (ANALYZE, BUFFERS) — FTS + pg_trgm ===");
    const planText = explainRows.map((r) => r["QUERY PLAN"]).join("\n");
    console.log(planText);

    const searchUrls = [
      `${baseUrl}/api/v1/products?q=royal+canin&pincode=${JAIPUR_PIN}&limit=20`,
      `${baseUrl}/api/v1/products?q=orijen+orthopedic&species=DOG&minPrice=25000&maxPrice=300000`,
      `${baseUrl}/api/v1/products?q=whiskas+gravy&pincode=${JAIPUR_PIN}`,
      `${baseUrl}/api/v1/products?species=DOG&categoryId=${category.id}&minPrice=30000&maxPrice=150000&sort=price_asc`,
      `${baseUrl}/api/v1/products?q=farmina&species=CAT&pincode=${JAIPUR_PIN}`,
      `${baseUrl}/api/v1/products?q=drools+dental&sort=relevance`,
    ];

    const timeGet = async (url: string): Promise<number> => {
      const start = performance.now();
      const res = await fetch(url);
      const elapsed = performance.now() - start;
      assert.equal(res.status, 200, `Unexpected HTTP ${res.status} for ${url}`);
      await res.json();
      return elapsed;
    };

    for (let i = 0; i < WARMUP_RUNS; i++) {
      await timeGet(searchUrls[i % searchUrls.length]!);
      await timeGet(`${baseUrl}/api/v1/products/bench-sku-${i}`);
    }

    const searchSamples: number[] = [];
    for (let i = 0; i < MEASURED_RUNS; i++) {
      searchSamples.push(await timeGet(searchUrls[i % searchUrls.length]!));
    }

    const pdpSamples: number[] = [];
    for (let i = 0; i < MEASURED_RUNS; i++) {
      pdpSamples.push(await timeGet(`${baseUrl}/api/v1/products/bench-sku-${i % 10}`));
    }

    console.log("\n=== LATENCY RESULTS ===");
    const searchStats = formatStats(
      `GET /api/v1/products (FTS + filters + PIN ${JAIPUR_PIN}, ${MEASURED_RUNS} reqs — note /api/v1/search is still a stub)`,
      searchSamples,
    );
    const pdpStats = formatStats(
      `GET /api/v1/products/:slug (PDP with Redis cache, ${MEASURED_RUNS} reqs)`,
      pdpSamples,
    );

    // Verify Redis PDP cache invalidation on concurrent variant price update
    const targetProduct = productRows[0]!;
    const targetVariant = await prisma.productVariant.findFirstOrThrow({
      where: { productId: targetProduct.id },
    });
    const warmRes = await fetch(`${baseUrl}/api/v1/products/${targetProduct.slug}`);
    assert.equal(warmRes.status, 200);
    const warmBody = (await warmRes.json()) as { data: { minPricePaise: number } };
    assert.equal(warmBody.data.minPricePaise, Number(targetVariant.pricePaise));

    const sellerToken = tokenService.signAccessToken({
      id: seller.user.id,
      role: "SELLER",
    }).accessToken;
    const newPrice = Number(targetVariant.pricePaise) - 500;
    const [updRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/seller/variants/${targetVariant.id}/inventory`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sellerToken}`,
        },
        body: JSON.stringify({ stockQuantity: 20, pricePaise: newPrice }),
      }),
      fetch(`${baseUrl}/api/v1/products/${targetProduct.slug}`),
    ]);
    assert.equal(updRes.status, 200);

    const postUpdateRes = await fetch(`${baseUrl}/api/v1/products/${targetProduct.slug}`);
    assert.equal(postUpdateRes.status, 200);
    const postUpdateBody = (await postUpdateRes.json()) as { data: { minPricePaise: number } };
    assert.equal(
      postUpdateBody.data.minPricePaise,
      newPrice,
      "Expected PDP cache invalidation to reflect updated price immediately",
    );
    console.log("PDP Redis cache invalidation check: PASS");

    assert.ok(
      searchStats.p95 < P95_BUDGET_MS,
      `Search p95 ${searchStats.p95.toFixed(2)}ms exceeded ${P95_BUDGET_MS}ms`,
    );
    assert.ok(
      pdpStats.p95 < P95_BUDGET_MS,
      `PDP p95 ${pdpStats.p95.toFixed(2)}ms exceeded ${P95_BUDGET_MS}ms`,
    );
  } finally {
    if (app) {
      await app.close();
    }
    try {
      execFileSync("docker", ["rm", "-f", redis.id]);
    } catch {
      // Already removed
    }
    await harness.teardown();
  }
}

runBenchmark().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
