import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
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
import { AddressesModule } from "../src/modules/addresses/addresses.module.js";
import { AuditLogModule } from "../src/modules/audit/audit-log.module.js";
import { AuthModule } from "../src/modules/auth/auth.module.js";
import { CartModule } from "../src/modules/cart/cart.module.js";
import { LedgerReconciliationService } from "../src/modules/ledger/ledger-reconciliation.service.js";
import { LedgerModule } from "../src/modules/ledger/ledger.module.js";
import { computeSubOrderLedgerAllocation } from "../src/modules/ledger/ledger.service.js";
import { CustomerOrdersService } from "../src/modules/orders/customer-orders.service.js";
import { OrdersController } from "../src/modules/orders/orders.controller.js";
import { OrdersService } from "../src/modules/orders/orders.service.js";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import {
  RAZORPAY_GATEWAY,
  type RazorpayGateway,
} from "../src/modules/payments/razorpay.gateway.js";
import { WebhooksController } from "../src/modules/payments/webhooks.controller.js";
import { ReviewsModule } from "../src/modules/reviews/reviews.module.js";
import { SettlementsService } from "../src/modules/settlements/settlements.service.js";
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

const WEBHOOK_SECRET = "dress_rehearsal_webhook_secret_test_only_12345";

function signWebhook(rawBody: Buffer, secret = WEBHOOK_SECRET): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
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

let harness: PostgresTestHarness;
let redisContainerId: string | undefined;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;
let settlementsService: SettlementsService;
let reconciliationService: LedgerReconciliationService;
let createOrderCalls = 0;
let createRefundCalls = 0;
let lastRefundAmountPaise: bigint | null = null;

before(async () => {
  harness = await setupPostgresTestHarness();
  const redis = startDisposableRedis();
  redisContainerId = redis.id;
  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = redis.url;
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.JWT_ACCESS_SECRET = "dress_rehearsal_access_secret_more_than_32_chars_01";
  process.env.JWT_REFRESH_SECRET = "dress_rehearsal_refresh_secret_more_than_32_chars_02";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.RAZORPAY_KEY_ID = "rzp_test_dress_rehearsal";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_dress_rehearsal_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAZORPAY_MODE = "test";

  const mockGateway: RazorpayGateway = {
    createOrder: async (input) => {
      createOrderCalls++;
      return {
        id: `order_dr_${createOrderCalls}_${input.receipt.slice(0, 8)}`,
        amountPaise: input.amountPaise,
        currency: input.currency,
        status: "created",
      };
    },
    fetchOrderPayments: async () => [],
    createRefund: async (paymentId, amountPaise) => {
      createRefundCalls++;
      lastRefundAmountPaise = amountPaise;
      return {
        id: `rfnd_dr_${createRefundCalls}_${paymentId.slice(0, 8)}`,
        paymentId,
        amountPaise,
        currency: "INR",
        status: "processed",
      };
    },
  };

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
      AddressesModule,
      CartModule,
      LedgerModule,
      ReviewsModule,
    ],
    controllers: [OrdersController, WebhooksController],
    providers: [
      { provide: RAZORPAY_GATEWAY, useValue: mockGateway },
      PaymentsService,
      OrdersService,
      CustomerOrdersService,
      SettlementsService,
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  })
  class LaunchDressRehearsalTestModule {}

  app = await NestFactory.create(LaunchDressRehearsalTestModule, {
    logger: false,
    rawBody: true,
  });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  settlementsService = app.get(SettlementsService);
  reconciliationService = app.get(LedgerReconciliationService);
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (harness) {
    await harness.teardown();
  }
  if (redisContainerId) {
    try {
      execFileSync("docker", ["rm", "-f", redisContainerId], { stdio: "ignore" });
    } catch {
      // Already removed
    }
  }
});

describe("Backend Launch Dress Rehearsal (Jaipur multi-vendor lifecycle, PostgreSQL 16)", () => {
  it("runs auth -> address -> cart -> idempotent checkout -> webhook replay -> settlement + cancel/refund -> reviews -> reconciliation", async () => {
    // Seed Jaipur city, serviceable PIN, category, and 2 distinct approved sellers
    const city = await createTestCity(prisma);
    const pincode = await prisma.serviceablePincode.create({
      data: {
        pincode: "302017",
        cityId: city.id,
        areaName: "Malviya Nagar",
        isServiceable: true,
      },
    });
    const category = await createTestCategory(prisma);

    const sellerA = await createTestSeller(prisma, city.id);
    const sellerB = await createTestSeller(prisma, city.id);
    await prisma.seller.update({
      where: { id: sellerA.seller.id },
      data: { commissionBps: 1233 },
    });
    await prisma.seller.update({
      where: { id: sellerB.seller.id },
      data: { commissionBps: 1500 },
    });
    await prisma.sellerServiceArea.createMany({
      data: [
        {
          sellerId: sellerA.seller.id,
          pincodeId: pincode.id,
          deliveryFeePaise: 4900n,
          isActive: true,
        },
        {
          sellerId: sellerB.seller.id,
          pincodeId: pincode.id,
          deliveryFeePaise: 9900n,
          isActive: true,
        },
      ],
    });

    const pA = await createTestProductWithVariant(prisma, {
      sellerId: sellerA.seller.id,
      categoryId: category.id,
      mrpPaise: 120000n,
      pricePaise: 100001n,
      stockQuantity: 10,
    });
    const pB = await createTestProductWithVariant(prisma, {
      sellerId: sellerB.seller.id,
      categoryId: category.id,
      mrpPaise: 60000n,
      pricePaise: 50000n,
      stockQuantity: 5,
    });

    // 1. Auth, Jaipur address & multi-vendor cart setup
    const registerRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `rehearsal-${randomUUID().slice(0, 8)}@petshelf.test`,
        password: "LaunchReadyPassword1",
        fullName: "Jaipur Launch Customer",
        phone: "9876543210",
      }),
    });
    assert.equal(registerRes.status, 201);
    const registerBody = (await registerRes.json()) as {
      data: { accessToken: string; user: { id: string } };
    };
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${registerBody.data.accessToken}`,
    };

    const addressRes = await fetch(`${baseUrl}/api/v1/addresses`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        label: "Home",
        recipientName: "Jaipur Launch Customer",
        recipientPhone: "9876543210",
        line1: "42 Gaurav Tower Road",
        pincode: "302017",
        isDefault: true,
      }),
    });
    assert.equal(addressRes.status, 201);
    const addressBody = (await addressRes.json()) as { data: { id: string } };

    const addARes = await fetch(`${baseUrl}/api/v1/cart/items`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ variantId: pA.variant.id, quantity: 2 }),
    });
    assert.equal(addARes.status, 201);

    const addBRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ variantId: pB.variant.id, quantity: 1 }),
    });
    assert.equal(addBRes.status, 201);

    // 2. Atomic Checkout & Idempotency-Key replay protection
    const idempotencyKey = `rehearsal-${randomUUID()}`;
    const checkoutRes1 = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: { ...authHeaders, "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ addressId: addressBody.data.id }),
    });
    assert.equal(checkoutRes1.status, 201);
    const checkout1 = (await checkoutRes1.json()) as {
      data: {
        id: string;
        status: string;
        subtotalPaise: string;
        deliveryFeePaise: string;
        totalPaise: string;
        subOrders: Array<{ id: string; sellerId: string; status: string }>;
        razorpay: { razorpayOrderId: string; amountPaise: string };
      };
    };

    assert.equal(checkout1.data.status, "PENDING_PAYMENT");
    assert.equal(checkout1.data.subtotalPaise, "250002");
    assert.equal(checkout1.data.deliveryFeePaise, "14800");
    assert.equal(checkout1.data.totalPaise, "264802");
    assert.equal(checkout1.data.subOrders.length, 2);
    assert.ok(checkout1.data.subOrders.every((so) => so.status === "PENDING_PAYMENT"));
    assert.equal(createOrderCalls, 1);

    // Duplicate retry with exact same Idempotency-Key
    const checkoutRes2 = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: { ...authHeaders, "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ addressId: addressBody.data.id }),
    });
    assert.equal(checkoutRes2.status, 200);
    const checkout2 = (await checkoutRes2.json()) as {
      data: { id: string; razorpay: { razorpayOrderId: string } };
    };
    assert.equal(checkout2.data.id, checkout1.data.id);
    assert.equal(checkout2.data.razorpay.razorpayOrderId, checkout1.data.razorpay.razorpayOrderId);
    assert.equal(createOrderCalls, 1);

    const variantAAfterCheckout = await prisma.productVariant.findUniqueOrThrow({
      where: { id: pA.variant.id },
    });
    const variantBAfterCheckout = await prisma.productVariant.findUniqueOrThrow({
      where: { id: pB.variant.id },
    });
    assert.equal(variantAAfterCheckout.stockQuantity, 8);
    assert.equal(variantBAfterCheckout.stockQuantity, 4);

    // 3. Signed Razorpay payment.captured webhook & replay protection
    const paymentEventId = `evt_dr_cap_${randomUUID()}`;
    const webhookPayload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_dr_${randomUUID().slice(0, 8)}`,
            order_id: checkout1.data.razorpay.razorpayOrderId,
            amount: Number(checkout1.data.razorpay.amountPaise),
            currency: "INR",
            status: "captured",
          },
        },
      },
    };
    const rawWebhookBody = Buffer.from(JSON.stringify(webhookPayload), "utf8");
    const webhookSignature = signWebhook(rawWebhookBody);

    const webhookRes1 = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": webhookSignature,
        "X-Razorpay-Event-Id": paymentEventId,
      },
      body: rawWebhookBody,
    });
    assert.equal(webhookRes1.status, 200);
    const webhookBody1 = (await webhookRes1.json()) as { data: { duplicate: boolean } };
    assert.equal(webhookBody1.data.duplicate, false);

    const orderAfterCapture = await prisma.order.findUniqueOrThrow({
      where: { id: checkout1.data.id },
      include: { subOrders: true },
    });
    assert.equal(orderAfterCapture.status, "CONFIRMED");
    assert.ok(orderAfterCapture.subOrders.every((so) => so.status === "CONFIRMED"));
    const ledgerCountAfterCapture = await prisma.ledgerEntry.count({
      where: { orderId: checkout1.data.id },
    });
    assert.ok(ledgerCountAfterCapture > 0);

    // Replay the exact same webhook event
    const webhookRes2 = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": webhookSignature,
        "X-Razorpay-Event-Id": paymentEventId,
      },
      body: rawWebhookBody,
    });
    assert.equal(webhookRes2.status, 200);
    const webhookBody2 = (await webhookRes2.json()) as { data: { duplicate: boolean } };
    assert.equal(webhookBody2.data.duplicate, true);

    const ledgerCountAfterReplay = await prisma.ledgerEntry.count({
      where: { orderId: checkout1.data.id },
    });
    assert.equal(ledgerCountAfterReplay, ledgerCountAfterCapture);
    assert.equal(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: pA.variant.id } }))
        .stockQuantity,
      8,
    );
    assert.equal(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: pB.variant.id } }))
        .stockQuantity,
      4,
    );

    // 4. Mixed post-payment lifecycle:
    //    - Seller A fulfills (DELIVERED past 7-day return window) and is settled by the weekly job
    //      while Seller B is still unsettled CONFIRMED.
    //    - Seller B is then cancelled/refunded (restoring Seller B stock & writing refund reversal)
    //      without affecting Seller A's already-created settlement.
    //    Note: Per settlements.int-spec.ts, if Seller B refunds *before* the weekly run,
    //    SettlementsService intentionally holds the PARTIALLY_REFUNDED parent order from
    //    auto-settlement pending manual finance review (documented in production-readiness-checklist.md).
    const subOrderA = orderAfterCapture.subOrders.find((so) => so.sellerId === sellerA.seller.id);
    const subOrderB = orderAfterCapture.subOrders.find((so) => so.sellerId === sellerB.seller.id);
    assert.ok(subOrderA);
    assert.ok(subOrderB);

    const settlementNow = new Date("2026-07-06T20:30:00.000Z");
    const deliveredPastWindow = new Date(settlementNow.getTime() - 10 * 24 * 60 * 60 * 1000);
    await prisma.subOrder.update({
      where: { id: subOrderA.id },
      data: { status: "DELIVERED", deliveredAt: deliveredPastWindow },
    });

    const settlementSummary = await settlementsService.calculateWeeklySettlements(settlementNow, 7);
    assert.equal(settlementSummary.settlementsCreated, 1);

    const sellerASettlement = await prisma.settlement.findFirstOrThrow({
      where: { sellerId: sellerA.seller.id },
      include: { items: true },
    });
    const expectedSellerA = computeSubOrderLedgerAllocation(200002n, 4900n, 1233);
    assert.equal(sellerASettlement.grossPaise, expectedSellerA.subOrderTotalPaise);
    assert.equal(sellerASettlement.commissionPaise, expectedSellerA.commissionPaise);
    assert.equal(sellerASettlement.netPayablePaise, expectedSellerA.sellerPayablePaise);
    assert.equal(sellerASettlement.items.length, 1);
    assert.equal(sellerASettlement.items[0]?.subOrderId, subOrderA.id);

    // Re-run is idempotent and never settles non-delivered Seller B
    assert.equal(await prisma.settlement.count({ where: { sellerId: sellerB.seller.id } }), 0);
    const repeatSummary = await settlementsService.calculateWeeklySettlements(settlementNow, 7);
    assert.equal(repeatSummary.settlementsCreated, 0);

    const cancelBRes = await fetch(`${baseUrl}/api/v1/orders/${checkout1.data.id}/cancel`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        subOrderIds: [subOrderB.id],
        reason: "Seller B out of stock before dispatch",
      }),
    });
    assert.equal(cancelBRes.status, 200);
    assert.equal(createRefundCalls, 1);
    assert.equal(lastRefundAmountPaise, 59900n);

    const refreshedSubOrderB = await prisma.subOrder.findUniqueOrThrow({
      where: { id: subOrderB.id },
    });
    assert.equal(refreshedSubOrderB.status, "CANCELLED");

    const paymentAfterPartialRefund = await prisma.payment.findFirstOrThrow({
      where: { orderId: checkout1.data.id },
    });
    assert.equal(paymentAfterPartialRefund.status, "PARTIALLY_REFUNDED");

    // Stock restored for Seller B only; Seller A remains decremented
    assert.equal(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: pB.variant.id } }))
        .stockQuantity,
      5,
    );
    assert.equal(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: pA.variant.id } }))
        .stockQuantity,
      8,
    );

    // 5. Verified-purchase review checks & final paise-exact ledger reconciliation
    const reviewARes = await fetch(`${baseUrl}/api/v1/products/${pA.product.id}/reviews`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        rating: 5,
        title: "Fresh kibble delivered in Jaipur",
        comment: "Arrived sealed and on time.",
      }),
    });
    assert.equal(reviewARes.status, 201);

    const updatedProductA = await prisma.product.findUniqueOrThrow({
      where: { id: pA.product.id },
    });
    assert.equal(updatedProductA.reviewCount, 1);
    assert.equal(Number(updatedProductA.avgRating), 5);

    const reviewBRes = await fetch(`${baseUrl}/api/v1/products/${pB.product.id}/reviews`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        rating: 1,
        title: "Cancelled order review attempt",
        comment: "Should be blocked because sub-order was never delivered.",
      }),
    });
    assert.equal(reviewBRes.status, 403);
    const reviewBBody = (await reviewBRes.json()) as {
      code?: string;
      error?: { code?: string };
    };
    assert.equal(reviewBBody.code ?? reviewBBody.error?.code, "VERIFIED_PURCHASE_REQUIRED");

    const updatedProductB = await prisma.product.findUniqueOrThrow({
      where: { id: pB.product.id },
    });
    assert.equal(updatedProductB.reviewCount, 0);

    const report = await reconciliationService.reconcile();
    assert.equal(report.balanced, true, JSON.stringify(report.anomalies));
    assert.equal(report.discrepancyPaise, "0");
    assert.equal(report.totalDebitsPaise, report.totalCreditsPaise);
    assert.equal(report.checkedPayments, 1);
    assert.equal(report.checkedSettlements, 1);
    assert.deepEqual(report.anomalies, []);
  });
});
