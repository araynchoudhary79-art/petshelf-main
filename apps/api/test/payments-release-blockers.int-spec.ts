import assert from "node:assert/strict";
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
import { AuditLogModule } from "../src/modules/audit/audit-log.module.js";
import { AuthModule } from "../src/modules/auth/auth.module.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import { CartModule } from "../src/modules/cart/cart.module.js";
import { LedgerModule } from "../src/modules/ledger/ledger.module.js";
import { CustomerOrdersService } from "../src/modules/orders/customer-orders.service.js";
import { OrdersController } from "../src/modules/orders/orders.controller.js";
import { OrdersService } from "../src/modules/orders/orders.service.js";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import {
  RAZORPAY_GATEWAY,
  type RazorpayGateway,
} from "../src/modules/payments/razorpay.gateway.js";
import { WebhooksController } from "../src/modules/payments/webhooks.controller.js";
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

const WEBHOOK_SECRET = "release_blocker_webhook_secret_test_only_12345";

function signWebhook(rawBody: Buffer, secret = WEBHOOK_SECRET): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

function isSqlState55000(err: unknown): boolean {
  if (typeof err === "object" && err !== null) {
    const meta = (err as { meta?: { code?: unknown } }).meta;
    if (meta?.code === "55000") {
      return true;
    }
  }
  return String(err).includes("55000");
}

let harness: PostgresTestHarness;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;
let tokenService: TokenService;
let mockOrderSeq = 0;

let sharedCityId: string;
let sharedPincodeId: string;
let sharedPincode: string;
let sharedCategoryId: string;

// Captured across scenarios for Scenario 5 double-entry verification
let multiSellerOrderId: string;
let partialRefundOrderId: string;
let partialRefundPaymentProviderId: string;

before(async () => {
  harness = await setupPostgresTestHarness();
  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = "redis://127.0.0.1:6379";
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.JWT_ACCESS_SECRET = "rel_blocker_access_secret_more_than_32_characters_01";
  process.env.JWT_REFRESH_SECRET = "rel_blocker_refresh_secret_more_than_32_characters_02";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.RAZORPAY_KEY_ID = "rzp_test_release_blocker";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_release_blocker_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAZORPAY_MODE = "test";

  const mockGateway: RazorpayGateway = {
    createOrder: async (input) => {
      mockOrderSeq++;
      return {
        id: `order_rb_${mockOrderSeq}_${input.receipt.slice(0, 8)}`,
        amountPaise: input.amountPaise,
        currency: input.currency,
        status: "created",
      };
    },
    fetchOrderPayments: async () => [],
    createRefund: async (paymentId, amountPaise) => ({
      id: `rfnd_rb_${paymentId.slice(0, 8)}`,
      paymentId,
      amountPaise,
      currency: "INR",
      status: "processed",
    }),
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
      CartModule,
      LedgerModule,
    ],
    controllers: [OrdersController, WebhooksController],
    providers: [
      { provide: RAZORPAY_GATEWAY, useValue: mockGateway },
      PaymentsService,
      OrdersService,
      CustomerOrdersService,
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  })
  class PaymentsReleaseBlockersTestModule {}

  app = await NestFactory.create(PaymentsReleaseBlockersTestModule, {
    logger: false,
    abortOnError: false,
    rawBody: true,
  });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  tokenService = app.get(TokenService);

  const city = await createTestCity(prisma);
  sharedCityId = city.id;
  sharedPincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
  const pin = await prisma.serviceablePincode.create({
    data: {
      pincode: sharedPincode,
      cityId: city.id,
      areaName: "Malviya Nagar",
      isServiceable: true,
    },
  });
  sharedPincodeId = pin.id;
  const cat = await createTestCategory(prisma);
  sharedCategoryId = cat.id;
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (harness) {
    await harness.teardown();
  }
});

async function createCustomerWithAddress() {
  const user = await prisma.user.create({
    data: {
      email: `rb-buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
      passwordHash: "hash",
      fullName: "Release Blocker Buyer",
      role: "CUSTOMER",
    },
  });
  const address = await prisma.address.create({
    data: {
      userId: user.id,
      cityId: sharedCityId,
      label: "Home",
      recipientName: "Release Blocker Buyer",
      recipientPhone: "9876543210",
      line1: "100 Tonk Road",
      pincode: sharedPincode,
      isDefault: true,
    },
  });
  const token = tokenService.signAccessToken({ id: user.id, role: "CUSTOMER" }).accessToken;
  return { user, address, token };
}

async function postWebhook(
  payload: unknown,
  opts: { signature?: string | null; eventId?: string } = {},
) {
  const rawBody = Buffer.from(JSON.stringify(payload), "utf8");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.signature === undefined) {
    headers["X-Razorpay-Signature"] = signWebhook(rawBody);
  } else if (opts.signature !== null) {
    headers["X-Razorpay-Signature"] = opts.signature;
  }
  if (opts.eventId) {
    headers["X-Razorpay-Event-Id"] = opts.eventId;
  }
  return fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
    method: "POST",
    headers,
    body: rawBody,
  });
}

describe("Payments & Ledger Release Blockers (HTTP + PostgreSQL 16)", () => {
  it("1. rejects missing and tampered Razorpay webhook signatures with 401 and zero DB side effects", async () => {
    const { token, address } = await createCustomerWithAddress();
    const seller = await createTestSeller(prisma, sharedCityId);
    const { variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: sharedCategoryId,
      mrpPaise: 60000n,
      pricePaise: 50000n,
      stockQuantity: 5,
    });

    const addRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ variantId: variant.id, quantity: 1 }),
    });
    assert.equal(addRes.status, 201);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": `rb-tamper-${randomUUID()}`,
      },
      body: JSON.stringify({ addressId: address.id }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: { id: string; razorpay: { razorpayOrderId: string; amountPaise: string } };
    };

    const payload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_tamper_${randomUUID().slice(0, 8)}`,
            order_id: checkoutBody.data.razorpay.razorpayOrderId,
            amount: Number(checkoutBody.data.razorpay.amountPaise),
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), "utf8");

    const missingSigRes = await postWebhook(payload, {
      signature: null,
      eventId: `evt_missing_${randomUUID()}`,
    });
    assert.equal(missingSigRes.status, 401);

    const tamperedSigRes = await postWebhook(payload, {
      signature: signWebhook(rawBody, "wrong_webhook_secret"),
      eventId: `evt_tampered_${randomUUID()}`,
    });
    assert.equal(tamperedSigRes.status, 401);

    assert.equal(await prisma.webhookEvent.count(), 0);
    assert.equal(await prisma.ledgerEntry.count({ where: { orderId: checkoutBody.data.id } }), 0);
    const order = await prisma.order.findUnique({ where: { id: checkoutBody.data.id } });
    const payment = await prisma.payment.findFirst({ where: { orderId: checkoutBody.data.id } });
    assert.equal(order?.status, "PENDING_PAYMENT");
    assert.equal(payment?.status, "PENDING");
  });

  it("2. handles replayed payment.captured webhook idempotently with zero duplicate ledger entries", async () => {
    const { token, address } = await createCustomerWithAddress();
    const sellerA = await createTestSeller(prisma, sharedCityId);
    const sellerB = await createTestSeller(prisma, sharedCityId);

    // Distinct commission_bps + positive delivery fees on both sellers
    await prisma.seller.update({ where: { id: sellerA.seller.id }, data: { commissionBps: 1233 } });
    await prisma.seller.update({ where: { id: sellerB.seller.id }, data: { commissionBps: 1500 } });
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: sellerA.seller.id,
        pincodeId: sharedPincodeId,
        deliveryFeePaise: 4900n,
        isActive: true,
      },
    });
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: sellerB.seller.id,
        pincodeId: sharedPincodeId,
        deliveryFeePaise: 9900n,
        isActive: true,
      },
    });

    const pA = await createTestProductWithVariant(prisma, {
      sellerId: sellerA.seller.id,
      categoryId: sharedCategoryId,
      mrpPaise: 120000n,
      pricePaise: 100001n,
      stockQuantity: 10,
    });
    const pB = await createTestProductWithVariant(prisma, {
      sellerId: sellerB.seller.id,
      categoryId: sharedCategoryId,
      mrpPaise: 60000n,
      pricePaise: 50000n,
      stockQuantity: 10,
    });

    for (const variantId of [pA.variant.id, pB.variant.id]) {
      const addRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ variantId, quantity: 1 }),
      });
      assert.equal(addRes.status, 201);
    }

    const checkoutRes = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": `rb-multi-${randomUUID()}`,
      },
      body: JSON.stringify({ addressId: address.id }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: {
        id: string;
        subtotalPaise: string;
        deliveryFeePaise: string;
        totalPaise: string;
        razorpay: { razorpayOrderId: string; amountPaise: string };
      };
    };
    assert.equal(checkoutBody.data.subtotalPaise, "150001");
    assert.equal(checkoutBody.data.deliveryFeePaise, "14800");
    assert.equal(checkoutBody.data.totalPaise, "164801");
    multiSellerOrderId = checkoutBody.data.id;

    const eventId = `evt_cap_replay_${randomUUID()}`;
    const payload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_multi_${randomUUID().slice(0, 8)}`,
            order_id: checkoutBody.data.razorpay.razorpayOrderId,
            amount: 164801,
          },
        },
      },
    };

    const firstRes = await postWebhook(payload, { eventId });
    assert.equal(firstRes.status, 200);
    const firstBody = (await firstRes.json()) as { data: { duplicate: boolean } };
    assert.equal(firstBody.data.duplicate, false);

    const ledgerCountAfterFirst = await prisma.ledgerEntry.count({
      where: { orderId: multiSellerOrderId },
    });
    assert.ok(ledgerCountAfterFirst > 0);
    const sumsAfterFirst = await prisma.$queryRaw<Array<{ direction: string; total: string }>>`
      SELECT direction::text AS direction, SUM(amount_paise)::text AS total
      FROM ledger_entries
      WHERE order_id = ${multiSellerOrderId}::uuid
      GROUP BY direction
    `;

    // Replay exact same webhook event
    const secondRes = await postWebhook(payload, { eventId });
    assert.equal(secondRes.status, 200);
    const secondBody = (await secondRes.json()) as { data: { duplicate: boolean } };
    assert.equal(secondBody.data.duplicate, true);

    assert.equal(await prisma.webhookEvent.count({ where: { externalEventId: eventId } }), 1);
    assert.equal(
      await prisma.ledgerEntry.count({ where: { orderId: multiSellerOrderId } }),
      ledgerCountAfterFirst,
    );
    const sumsAfterSecond = await prisma.$queryRaw<Array<{ direction: string; total: string }>>`
      SELECT direction::text AS direction, SUM(amount_paise)::text AS total
      FROM ledger_entries
      WHERE order_id = ${multiSellerOrderId}::uuid
      GROUP BY direction
    `;
    assert.deepEqual(sumsAfterSecond, sumsAfterFirst);

    const order = await prisma.order.findUnique({
      where: { id: multiSellerOrderId },
      include: { subOrders: true },
    });
    assert.equal(order?.status, "CONFIRMED");
    assert.ok(order.subOrders.every((so) => so.status === "CONFIRMED"));
  });

  it("3. restores stock once on payment.failed and ignores replayed payment.failed webhooks", async () => {
    const { token, address } = await createCustomerWithAddress();
    const seller = await createTestSeller(prisma, sharedCityId);
    const { variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: sharedCategoryId,
      mrpPaise: 50000n,
      pricePaise: 40000n,
      stockQuantity: 5,
    });

    const addRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ variantId: variant.id, quantity: 2 }),
    });
    assert.equal(addRes.status, 201);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": `rb-fail-${randomUUID()}`,
      },
      body: JSON.stringify({ addressId: address.id }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: { id: string; razorpay: { razorpayOrderId: string } };
    };

    assert.equal(
      (await prisma.productVariant.findUnique({ where: { id: variant.id } }))?.stockQuantity,
      3,
    );

    const failEventId = `evt_fail_${randomUUID()}`;
    const failPayload = {
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: `pay_fail_${randomUUID().slice(0, 8)}`,
            order_id: checkoutBody.data.razorpay.razorpayOrderId,
            error_description: "Bank declined",
          },
        },
      },
    };

    const failRes1 = await postWebhook(failPayload, { eventId: failEventId });
    assert.equal(failRes1.status, 200);
    assert.equal(
      (await prisma.productVariant.findUnique({ where: { id: variant.id } }))?.stockQuantity,
      5,
    );

    const order = await prisma.order.findUnique({
      where: { id: checkoutBody.data.id },
      include: { subOrders: true },
    });
    assert.equal(order?.status, "CANCELLED");
    assert.ok(order.subOrders.every((so) => so.status === "CANCELLED"));

    // Replay same event ID -> stock must stay at 5
    const failRes2 = await postWebhook(failPayload, { eventId: failEventId });
    assert.equal(failRes2.status, 200);
    assert.equal(
      (await prisma.productVariant.findUnique({ where: { id: variant.id } }))?.stockQuantity,
      5,
    );

    // Different event ID for already-cancelled order -> stock must STILL stay at 5
    const failRes3 = await postWebhook(failPayload, { eventId: `evt_fail_dup_${randomUUID()}` });
    assert.equal(failRes3.status, 200);
    assert.equal(
      (await prisma.productVariant.findUnique({ where: { id: variant.id } }))?.stockQuantity,
      5,
    );
  });

  it("4. strips client-supplied price tampering fields on cart and checkout", async () => {
    const { token, address } = await createCustomerWithAddress();
    const seller = await createTestSeller(prisma, sharedCityId);
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: seller.seller.id,
        pincodeId: sharedPincodeId,
        deliveryFeePaise: 7500n,
        isActive: true,
      },
    });
    const { variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: sharedCategoryId,
      mrpPaise: 99900n,
      pricePaise: 85000n,
      stockQuantity: 10,
    });

    const addRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        variantId: variant.id,
        quantity: 2,
        pricePaise: 1,
        unitPricePaise: 1,
        subtotalPaise: 1,
        totalPaise: 1,
        amountPaise: 1,
        discountPaise: 999999,
      }),
    });
    assert.equal(addRes.status, 201);
    const cartBody = (await addRes.json()) as { data: { subtotalPaise: string } };
    assert.equal(cartBody.data.subtotalPaise, "170000");

    const checkoutRes = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": `rb-price-${randomUUID()}`,
      },
      body: JSON.stringify({
        addressId: address.id,
        pricePaise: 1,
        unitPricePaise: 1,
        subtotalPaise: 1,
        totalPaise: 1,
        amountPaise: 1,
        discountPaise: 999999,
      }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: {
        id: string;
        subtotalPaise: string;
        deliveryFeePaise: string;
        discountPaise: string;
        totalPaise: string;
        razorpay: { razorpayOrderId: string; amountPaise: string };
      };
    };

    assert.equal(checkoutBody.data.subtotalPaise, "170000");
    assert.equal(checkoutBody.data.deliveryFeePaise, "7500");
    assert.equal(checkoutBody.data.discountPaise, "0");
    assert.equal(checkoutBody.data.totalPaise, "177500");
    assert.equal(checkoutBody.data.razorpay.amountPaise, "177500");

    const persistedOrder = await prisma.order.findUnique({
      where: { id: checkoutBody.data.id },
      include: {
        subOrders: { include: { items: true } },
        payments: true,
      },
    });
    assert.ok(persistedOrder);
    assert.equal(persistedOrder.totalPaise, 177500n);
    assert.equal(persistedOrder.discountPaise, 0n);
    assert.equal(persistedOrder.subOrders[0]?.items[0]?.unitPricePaise, 85000n);
    assert.equal(persistedOrder.subOrders[0]?.items[0]?.lineTotalPaise, 170000n);
    assert.equal(persistedOrder.payments[0]?.amountPaise, 177500n);

    // Capture this order so Scenario 5 can exercise a partial refund on it
    partialRefundOrderId = persistedOrder.id;
    partialRefundPaymentProviderId = `pay_partial_${randomUUID().slice(0, 8)}`;
    const captureRes = await postWebhook(
      {
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: partialRefundPaymentProviderId,
              order_id: checkoutBody.data.razorpay.razorpayOrderId,
              amount: 177500,
            },
          },
        },
      },
      { eventId: `evt_cap_partial_src_${randomUUID()}` },
    );
    assert.equal(captureRes.status, 200);
  });

  it("5. maintains double-entry balance, exact commission alignment, and SQL immutability across capture + full/partial refunds", async () => {
    const multiPayment = await prisma.payment.findFirst({
      where: { orderId: multiSellerOrderId },
    });
    assert.ok(multiPayment?.providerPaymentId);

    // Full refund on multi-seller order (with positive delivery fees)
    const fullRefundRes = await postWebhook(
      {
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: `rfnd_full_${randomUUID().slice(0, 8)}`,
              payment_id: multiPayment.providerPaymentId,
              amount: Number(multiPayment.amountPaise),
            },
          },
        },
      },
      { eventId: `evt_rfnd_full_${randomUUID()}` },
    );
    assert.equal(fullRefundRes.status, 200);

    // Partial refund on second order
    const partialRefundRes = await postWebhook(
      {
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: `rfnd_part_${randomUUID().slice(0, 8)}`,
              payment_id: partialRefundPaymentProviderId,
              amount: 50000,
            },
          },
        },
      },
      { eventId: `evt_rfnd_part_${randomUUID()}` },
    );
    assert.equal(partialRefundRes.status, 200);

    // 1. Global SUM(DEBIT) === SUM(CREDIT)
    const globalTotals = await prisma.$queryRaw<Array<{ direction: string; total: string }>>`
      SELECT direction::text AS direction, SUM(amount_paise)::text AS total
      FROM ledger_entries
      GROUP BY direction
    `;
    const debitTotal = BigInt(globalTotals.find((r) => r.direction === "DEBIT")?.total ?? "0");
    const creditTotal = BigInt(globalTotals.find((r) => r.direction === "CREDIT")?.total ?? "0");
    assert.ok(debitTotal > 0n);
    assert.equal(debitTotal, creditTotal);

    // 2. Per order_id balance === 0
    const byOrder = await prisma.$queryRaw<Array<{ order_id: string; net: string }>>`
      SELECT order_id, SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END)::text AS net
      FROM ledger_entries
      GROUP BY order_id
    `;
    assert.ok(byOrder.length >= 2);
    for (const row of byOrder) {
      assert.equal(row.net, "0", `Unbalanced order ${row.order_id}: net=${row.net}`);
    }

    // 3. Per transaction_group_id balance === 0
    const byGroup = await prisma.$queryRaw<Array<{ transaction_group_id: string; net: string }>>`
      SELECT transaction_group_id, SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END)::text AS net
      FROM ledger_entries
      GROUP BY transaction_group_id
    `;
    assert.ok(byGroup.length >= 4);
    for (const row of byGroup) {
      assert.equal(row.net, "0", `Unbalanced group ${row.transaction_group_id}: net=${row.net}`);
    }

    // 4. Exact commission alignment on multi-seller order with deliveryFeePaise > 0
    const subOrders = await prisma.subOrder.findMany({
      where: { orderId: multiSellerOrderId },
    });
    assert.equal(subOrders.length, 2);

    const perSubOrderLedger = await prisma.$queryRaw<
      Array<{
        sub_order_id: string;
        comm_credit: string;
        comm_debit: string;
        payable_credit: string;
        payable_debit: string;
      }>
    >`
      SELECT
        sub_order_id,
        SUM(CASE WHEN account_type = 'PLATFORM_COMMISSION' AND direction = 'CREDIT' THEN amount_paise ELSE 0 END)::text AS comm_credit,
        SUM(CASE WHEN account_type = 'PLATFORM_COMMISSION' AND direction = 'DEBIT' THEN amount_paise ELSE 0 END)::text AS comm_debit,
        SUM(CASE WHEN account_type = 'SELLER_PAYABLE' AND direction = 'CREDIT' THEN amount_paise ELSE 0 END)::text AS payable_credit,
        SUM(CASE WHEN account_type = 'SELLER_PAYABLE' AND direction = 'DEBIT' THEN amount_paise ELSE 0 END)::text AS payable_debit
      FROM ledger_entries
      WHERE order_id = ${multiSellerOrderId}::uuid AND sub_order_id IS NOT NULL
      GROUP BY sub_order_id
    `;
    assert.equal(perSubOrderLedger.length, 2);

    for (const so of subOrders) {
      assert.ok(so.deliveryFeePaise > 0n);
      const row = perSubOrderLedger.find((r) => r.sub_order_id === so.id);
      assert.ok(row);
      assert.equal(BigInt(row.comm_credit), so.commissionPaise);
      assert.equal(
        BigInt(row.comm_credit) + BigInt(row.payable_credit),
        so.subtotalPaise + so.deliveryFeePaise,
      );
      // Full refund mirrors the exact same split
      assert.equal(BigInt(row.comm_debit), BigInt(row.comm_credit));
      assert.equal(BigInt(row.payable_debit), BigInt(row.payable_credit));
    }

    // Confirm partial refund recorded as PARTIALLY_REFUNDED
    const partialPayment = await prisma.payment.findFirst({
      where: { orderId: partialRefundOrderId },
    });
    assert.equal(partialPayment?.status, "PARTIALLY_REFUNDED");

    // 5. Direct SQL UPDATE and DELETE must fail with PostgreSQL SQLSTATE 55000
    const sample = await prisma.ledgerEntry.findFirstOrThrow();
    await assert.rejects(
      () =>
        prisma.$executeRaw`UPDATE "ledger_entries" SET "amount_paise" = 1 WHERE "id" = ${sample.id}::uuid`,
      (err: unknown) => isSqlState55000(err),
    );
    await assert.rejects(
      () => prisma.$executeRaw`DELETE FROM "ledger_entries" WHERE "id" = ${sample.id}::uuid`,
      (err: unknown) => isSqlState55000(err),
    );
  });
});
