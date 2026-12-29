import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { Module, type INestApplication } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { GlobalExceptionFilter } from "../src/common/filters/global-exception.filter.js";
import { ResponseEnvelopeInterceptor } from "../src/common/interceptors/response-envelope.interceptor.js";
import { validateEnv } from "../src/config/env.schema.js";
import { InfraModule } from "../src/infra/infra.module.js";
import { PrismaService } from "../src/infra/prisma.service.js";
import { AdminModule } from "../src/modules/admin/admin.module.js";
import { AuditLogModule } from "../src/modules/audit/audit-log.module.js";
import { AuthModule } from "../src/modules/auth/auth.module.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import { NotificationsModule } from "../src/modules/notifications/notifications.module.js";
import { SearchModule } from "../src/modules/search/search.module.js";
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

let harness: PostgresTestHarness;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;
let tokenService: TokenService;

before(async () => {
  harness = await setupPostgresTestHarness();
  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = "redis://127.0.0.1:6379";
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.JWT_ACCESS_SECRET = "admin_search_int_access_secret_more_than_32_chars_01";
  process.env.JWT_REFRESH_SECRET = "admin_search_int_refresh_secret_more_than_32_chars_02";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  @Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: validateEnv,
      }),
      InfraModule,
      AuditLogModule,
      AuthModule,
      AdminModule,
      SearchModule,
      NotificationsModule,
    ],
    providers: [
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  })
  class AdminSearchTestModule {}

  app = await NestFactory.create(AdminSearchTestModule, { logger: false });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  tokenService = app.get(TokenService);
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (harness) {
    await harness.teardown();
  }
});

describe("Admin DB-backed ops, GIN trigram search & notifications (PostgreSQL 16)", () => {
  it("persists admin cities/pincodes with audit logs, returns live analytics/orders/fraud alerts, and serves GIN trigram search", async () => {
    const admin = await prisma.user.create({
      data: {
        email: `adm-ops-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Ops Admin",
        role: "ADMIN",
      },
    });
    const adminToken = tokenService.signAccessToken({ id: admin.id, role: "ADMIN" }).accessToken;
    const adminHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    };

    // 1. Admin creates city & pincode -> persisted + audit_logs written + 409 on duplicate
    const cityRes = await fetch(`${baseUrl}/api/v1/admin/cities`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "Jodhpur",
        state: "Rajasthan",
        slug: "jodhpur",
        isActive: true,
      }),
    });
    assert.equal(cityRes.status, 201);
    const cityBody = (await cityRes.json()) as { data: { id: string; slug: string } };
    assert.equal(cityBody.data.slug, "jodhpur");

    const dupCityRes = await fetch(`${baseUrl}/api/v1/admin/cities`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "Jodhpur",
        state: "Rajasthan",
        slug: "jodhpur",
        isActive: true,
      }),
    });
    assert.equal(dupCityRes.status, 409);

    const pinRes = await fetch(`${baseUrl}/api/v1/admin/pincodes`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        pincode: "342001",
        cityId: cityBody.data.id,
        zoneName: "Ratanada",
        isActive: true,
        codEnabled: true,
      }),
    });
    assert.equal(pinRes.status, 201);

    // 2. Seed Jaipur marketplace activity for analytics, orders, fraud alerts, and search
    const jaipur = await createTestCity(prisma);
    const jaipurPin = await prisma.serviceablePincode.create({
      data: {
        pincode: "302017",
        cityId: jaipur.id,
        areaName: "Malviya Nagar",
        isServiceable: true,
      },
    });
    const seller = await createTestSeller(prisma, jaipur.id);
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: seller.seller.id,
        pincodeId: jaipurPin.id,
        deliveryFeePaise: 4900n,
        isActive: true,
      },
    });
    const category = await createTestCategory(prisma);
    const { product, variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: category.id,
      mrpPaise: 120000n,
      pricePaise: 100001n,
      stockQuantity: 10,
    });
    await prisma.product.update({
      where: { id: product.id },
      data: { title: "Royal Canin Labrador Puppy Food" },
    });

    // Unapproved product should never appear in /api/v1/search
    const hidden = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 40000n,
      stockQuantity: 5,
    });
    await prisma.product.update({
      where: { id: hidden.product.id },
      data: { title: "Royal Canin Hidden Draft", status: "DRAFT" },
    });

    const buyer = await prisma.user.create({
      data: {
        email: `ops-buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Ops Buyer",
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    await prisma.order.create({
      data: {
        orderNumber: `PS-OPS-${randomUUID().slice(0, 8)}`,
        userId: buyer.id,
        cityId: jaipur.id,
        idempotencyKey: `ops-ord-${randomUUID()}`,
        status: "CONFIRMED",
        subtotalPaise: 100001n,
        deliveryFeePaise: 4900n,
        discountPaise: 0n,
        totalPaise: 104901n,
        addressSnapshot: { pincode: "302017" },
        payments: {
          create: {
            provider: "RAZORPAY",
            providerOrderId: `rzp_ops_${randomUUID().slice(0, 8)}`,
            providerPaymentId: `pay_ops_${randomUUID().slice(0, 8)}`,
            amountPaise: 104901n,
            currency: "INR",
            status: "CAPTURED",
          },
        },
        subOrders: {
          create: {
            subOrderNumber: `SUB-OPS-${randomUUID().slice(0, 8)}`,
            sellerId: seller.seller.id,
            status: "CONFIRMED",
            subtotalPaise: 100001n,
            deliveryFeePaise: 4900n,
            commissionBps: 1000,
            commissionPaise: 10000n,
            sellerNetPaise: 90001n,
            items: {
              create: {
                variantId: variant.id,
                productTitle: "Royal Canin Labrador Puppy Food",
                variantName: variant.variantName,
                sku: variant.sku,
                quantity: 1,
                unitMrpPaise: 120000n,
                unitPricePaise: 100001n,
                lineTotalPaise: 100001n,
              },
            },
          },
        },
      },
    });

    // 3. Verify live overview, analytics, orders, audit-logs, and fraud-alerts
    const overviewRes = await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: adminHeaders });
    assert.equal(overviewRes.status, 200);
    const overviewBody = (await overviewRes.json()) as {
      data: { totalUsers: number; totalOrders: number; totalGmvPaise: string };
    };
    assert.ok(overviewBody.data.totalUsers >= 2);
    assert.equal(overviewBody.data.totalOrders, 1);
    assert.equal(overviewBody.data.totalGmvPaise, "104901");

    const analyticsRes = await fetch(`${baseUrl}/api/v1/admin/analytics`, {
      headers: adminHeaders,
    });
    assert.equal(analyticsRes.status, 200);
    const analyticsBody = (await analyticsRes.json()) as {
      data: {
        gmvPaise: string;
        commissionPaise: string;
        citySales: Array<{ cityName: string; gmvPaise: string }>;
        topCategories: Array<{ gmvPaise: string }>;
      };
    };
    assert.equal(analyticsBody.data.gmvPaise, "104901");
    assert.equal(analyticsBody.data.commissionPaise, "10000");
    assert.equal(analyticsBody.data.citySales[0]?.cityName, "Jaipur");
    assert.equal(analyticsBody.data.citySales[0]?.gmvPaise, "104901");
    assert.equal(analyticsBody.data.topCategories[0]?.gmvPaise, "100001");

    const ordersRes = await fetch(
      `${baseUrl}/api/v1/admin/orders?status=CONFIRMED&sellerId=${seller.seller.id}`,
      { headers: adminHeaders },
    );
    assert.equal(ordersRes.status, 200);
    const ordersBody = (await ordersRes.json()) as {
      data: Array<{ totalPaise: string; subOrders: Array<{ commissionPaise: string }> }>;
      meta: { total: number };
    };
    assert.equal(ordersBody.meta.total, 1);
    assert.equal(ordersBody.data[0]?.totalPaise, "104901");
    assert.equal(ordersBody.data[0]?.subOrders[0]?.commissionPaise, "10000");

    const logsRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs?actorRole=ADMIN`, {
      headers: adminHeaders,
    });
    assert.equal(logsRes.status, 200);
    const logsBody = (await logsRes.json()) as {
      data: Array<{ action: string }>;
      meta: { total: number };
    };
    assert.ok(logsBody.meta.total >= 2);
    assert.ok(logsBody.data.some((l) => l.action === "ADMIN_CITY_CREATED"));
    assert.ok(logsBody.data.some((l) => l.action === "ADMIN_PINCODE_CREATED"));

    const alertsRes = await fetch(`${baseUrl}/api/v1/admin/fraud-alerts`, {
      headers: adminHeaders,
    });
    assert.equal(alertsRes.status, 200);
    const alertsBody = (await alertsRes.json()) as {
      data: Array<{ ruleCode: string; entityId: string }>;
    };
    assert.ok(
      alertsBody.data.some((a) => a.ruleCode === "ACCOUNT_LOCKOUT_RISK" && a.entityId === buyer.id),
    );

    // 4. Verify live GET /api/v1/search with city scoping, FTS, and GIN trigram (`p.title % q`) typo match
    const trigramSearchRes = await fetch(
      `${baseUrl}/api/v1/search?q=royel+canin+labrador+puppy&cityId=${jaipur.id}`,
    );
    assert.equal(trigramSearchRes.status, 200);
    const trigramBody = (await trigramSearchRes.json()) as {
      data: Array<{ id: string }>;
      meta: { total: number };
    };
    assert.equal(trigramBody.meta.total, 1);
    assert.equal(trigramBody.data[0]?.id, product.id);

    const ftsSearchRes = await fetch(`${baseUrl}/api/v1/search?q=royal+canin&cityId=${jaipur.id}`);
    assert.equal(ftsSearchRes.status, 200);
    const ftsBody = (await ftsSearchRes.json()) as {
      data: Array<{ id: string }>;
      meta: { total: number };
    };
    assert.equal(ftsBody.meta.total, 1);
    assert.equal(ftsBody.data[0]?.id, product.id);

    // Different city returns zero results
    const otherCitySearch = await fetch(
      `${baseUrl}/api/v1/search?q=royal+canin&cityId=${cityBody.data.id}`,
    );
    assert.equal(otherCitySearch.status, 200);
    const otherBody = (await otherCitySearch.json()) as { meta: { total: number } };
    assert.equal(otherBody.meta.total, 0);

    // 5. Verify GET /api/v1/notifications (401 unauth, clean empty paginated envelope when authed)
    const unauthNotif = await fetch(`${baseUrl}/api/v1/notifications`);
    assert.equal(unauthNotif.status, 401);

    const authNotif = await fetch(`${baseUrl}/api/v1/notifications?page=2&limit=10`, {
      headers: adminHeaders,
    });
    assert.equal(authNotif.status, 200);
    const notifBody = (await authNotif.json()) as {
      data: unknown[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    };
    assert.deepEqual(notifBody.data, []);
    assert.deepEqual(notifBody.meta, { page: 2, limit: 10, total: 0, totalPages: 0 });
  });
});
