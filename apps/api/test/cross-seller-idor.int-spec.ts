import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { PrismaService } from "../src/infra/prisma.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";
import {
  createTestCategory,
  createTestCity,
  createTestProductWithVariant,
  createTestSeller,
} from "./helpers/test-factories.js";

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

let harness: PostgresTestHarness;
let redisContainerId: string | undefined;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;

let sellerAToken: string;
let sellerAId: string;
let sellerBId: string;
let sellerBProductId: string;
let sellerBVariantId: string;
let sellerBSubOrderId: string;
let sellerBServiceAreaId: string;
let categoryId: string;
let brandId: string;

before(async () => {
  harness = await setupPostgresTestHarness();
  const redis = startDisposableRedis();
  redisContainerId = redis.id;

  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = redis.url;
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.JWT_ACCESS_SECRET = "cross_seller_idor_access_secret_more_than_32_chars_1";
  process.env.JWT_REFRESH_SECRET = "cross_seller_idor_refresh_secret_more_than_32_chars_2";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  const { AppModule } = await import("../src/app.module.js");
  app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  const tokenService = app.get(TokenService);

  const city = await createTestCity(prisma);
  const pincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
  const pin = await prisma.serviceablePincode.create({
    data: { pincode, cityId: city.id, areaName: "C-Scheme", isServiceable: true },
  });
  const category = await createTestCategory(prisma);
  categoryId = category.id;
  const brand = await prisma.brand.create({
    data: {
      name: `IDOR Brand ${randomUUID().slice(0, 6)}`,
      slug: `idor-brand-${randomUUID().slice(0, 6)}`,
    },
  });
  brandId = brand.id;

  const sellerA = await createTestSeller(prisma, city.id);
  const sellerB = await createTestSeller(prisma, city.id);
  sellerAId = sellerA.seller.id;
  sellerBId = sellerB.seller.id;
  sellerAToken = tokenService.signAccessToken({ id: sellerA.user.id, role: "SELLER" }).accessToken;

  const sellerBArea = await prisma.sellerServiceArea.create({
    data: {
      sellerId: sellerB.seller.id,
      pincodeId: pin.id,
      deliveryFeePaise: 4900n,
      isActive: true,
    },
  });
  sellerBServiceAreaId = sellerBArea.id;

  const { product: prodB, variant: varB } = await createTestProductWithVariant(prisma, {
    sellerId: sellerB.seller.id,
    categoryId: category.id,
    mrpPaise: 150000n,
    pricePaise: 120000n,
    stockQuantity: 10,
  });
  sellerBProductId = prodB.id;
  sellerBVariantId = varB.id;

  const buyer = await prisma.user.create({
    data: {
      email: `idor-buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
      passwordHash: "hash",
      fullName: "IDOR Buyer",
    },
  });
  const orderB = await prisma.order.create({
    data: {
      orderNumber: `PS-IDOR-${randomUUID().slice(0, 8)}`,
      userId: buyer.id,
      cityId: city.id,
      idempotencyKey: `idor-ord-${randomUUID()}`,
      status: "CONFIRMED",
      subtotalPaise: 120000n,
      deliveryFeePaise: 4900n,
      discountPaise: 0n,
      totalPaise: 124900n,
      addressSnapshot: { pincode },
      subOrders: {
        create: {
          subOrderNumber: `SUB-IDOR-${randomUUID().slice(0, 8)}`,
          sellerId: sellerB.seller.id,
          status: "CONFIRMED",
          subtotalPaise: 120000n,
          deliveryFeePaise: 4900n,
          commissionBps: 1000,
          commissionPaise: 12000n,
          sellerNetPaise: 108000n,
          items: {
            create: {
              variantId: varB.id,
              productTitle: prodB.title,
              variantName: varB.variantName,
              sku: varB.sku,
              quantity: 1,
              unitMrpPaise: 150000n,
              unitPricePaise: 120000n,
              lineTotalPaise: 120000n,
            },
          },
        },
      },
    },
    include: { subOrders: true },
  });
  sellerBSubOrderId = orderB.subOrders[0]!.id;
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (redisContainerId) {
    try {
      execFileSync("docker", ["rm", "-f", redisContainerId]);
    } catch {
      // Already removed
    }
  }
  if (harness) {
    await harness.teardown();
  }
});

describe("Cross-Seller 403 IDOR Isolation (PostgreSQL 16 + Redis 7)", () => {
  it("blocks Seller A from reading, updating, deleting, adding variants, or altering stock/sub-orders of Seller B", async () => {
    const auth = { Authorization: `Bearer ${sellerAToken}`, "Content-Type": "application/json" };

    // 1. Update Seller B product
    const patchProd = await fetch(`${baseUrl}/api/v1/seller/products/${sellerBProductId}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ title: "Hijacked Title", status: "PENDING_APPROVAL" }),
    });
    assert.equal(patchProd.status, 403);

    // 2. Delete Seller B product
    const delProd = await fetch(`${baseUrl}/api/v1/seller/products/${sellerBProductId}`, {
      method: "DELETE",
      headers: auth,
    });
    assert.equal(delProd.status, 403);

    // 3. Add variant to Seller B product
    const addVar = await fetch(`${baseUrl}/api/v1/seller/products/${sellerBProductId}/variants`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        sku: `HIJACK-${randomUUID().slice(0, 6)}`,
        label: "1 kg",
        mrpPaise: 50000,
        pricePaise: 40000,
        stockQuantity: 5,
      }),
    });
    assert.equal(addVar.status, 403);

    // 4. Update Seller B variant
    const patchVar = await fetch(`${baseUrl}/api/v1/seller/variants/${sellerBVariantId}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ pricePaise: 1, stockQuantity: 0 }),
    });
    assert.equal(patchVar.status, 403);

    // 5. Update Seller B variant inventory
    const patchInv = await fetch(
      `${baseUrl}/api/v1/seller/variants/${sellerBVariantId}/inventory`,
      {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ stockQuantity: 999, pricePaise: 1 }),
      },
    );
    assert.equal(patchInv.status, 403);

    // 6. Read Seller B sub-order
    const getSub = await fetch(`${baseUrl}/api/v1/seller/sub-orders/${sellerBSubOrderId}`, {
      headers: auth,
    });
    assert.equal(getSub.status, 403);

    // 7. Advance fulfillment status on Seller B sub-order
    const packSub = await fetch(`${baseUrl}/api/v1/seller/sub-orders/${sellerBSubOrderId}/status`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ status: "PACKED" }),
    });
    assert.equal(packSub.status, 403);

    // 8. Cancel Seller B sub-order
    const cancelSub = await fetch(
      `${baseUrl}/api/v1/seller/sub-orders/${sellerBSubOrderId}/status`,
      {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ status: "CANCELLED", cancellationReason: "Cross-seller hijack" }),
      },
    );
    assert.equal(cancelSub.status, 403);

    // 9. Delete Seller B service area
    const delArea = await fetch(`${baseUrl}/api/v1/seller/service-areas/${sellerBServiceAreaId}`, {
      method: "DELETE",
      headers: auth,
    });
    assert.equal(delArea.status, 403);

    // Verify ZERO mutations occurred in PostgreSQL
    const prodB = await prisma.product.findUnique({ where: { id: sellerBProductId } });
    const varB = await prisma.productVariant.findUnique({ where: { id: sellerBVariantId } });
    const subB = await prisma.subOrder.findUnique({ where: { id: sellerBSubOrderId } });
    const areaB = await prisma.sellerServiceArea.findUnique({
      where: { id: sellerBServiceAreaId },
    });
    assert.ok(prodB && prodB.title !== "Hijacked Title");
    assert.equal(varB?.pricePaise, 120000n);
    assert.equal(varB?.stockQuantity, 10);
    assert.equal(subB?.status, "CONFIRMED");
    assert.ok(areaB);
  });

  it("ignores sellerId spoofing in request body and query parameters", async () => {
    const auth = { Authorization: `Bearer ${sellerAToken}`, "Content-Type": "application/json" };

    // Create product trying to inject sellerId = Seller B
    const createRes = await fetch(`${baseUrl}/api/v1/seller/products?sellerId=${sellerBId}`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        sellerId: sellerBId,
        categoryId,
        brandId,
        title: "Seller A Owned Kibble",
        description: "High protein dry food for adult dogs in Jaipur",
        species: "DOG",
        submitForModeration: false,
        variants: [
          {
            sku: `SA-OWN-${randomUUID().slice(0, 8)}`,
            label: "3 kg",
            mrpPaise: 100000,
            pricePaise: 90000,
            stockQuantity: 10,
            isActive: true,
          },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as { data: { id: string } };
    const createdInDb = await prisma.product.findUnique({ where: { id: createdBody.data.id } });
    assert.equal(createdInDb?.sellerId, sellerAId);
    assert.notEqual(createdInDb?.sellerId, sellerBId);

    // Query seller list endpoints with ?sellerId=sellerBId — must return zero of Seller B's rows
    const listProds = await fetch(`${baseUrl}/api/v1/seller/products?sellerId=${sellerBId}`, {
      headers: auth,
    });
    assert.equal(listProds.status, 200);
    const prodsJson = (await listProds.json()) as { data: Array<{ id: string }> };
    assert.equal(
      prodsJson.data.some((p) => p.id === sellerBProductId),
      false,
    );

    const listSubs = await fetch(`${baseUrl}/api/v1/seller/sub-orders?sellerId=${sellerBId}`, {
      headers: auth,
    });
    assert.equal(listSubs.status, 200);
    const subsJson = (await listSubs.json()) as { data: Array<{ id: string }> };
    assert.equal(
      subsJson.data.some((so) => so.id === sellerBSubOrderId),
      false,
    );
  });
});
