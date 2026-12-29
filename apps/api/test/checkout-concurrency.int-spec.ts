import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { ConflictException } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import type { EnvConfigService } from "../src/config/env-config.service.js";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { CartService } from "../src/modules/cart/cart.service.js";
import { CouponsService } from "../src/modules/cart/coupons.service.js";
import { LedgerService } from "../src/modules/ledger/ledger.service.js";
import { OrdersService } from "../src/modules/orders/orders.service.js";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import type { RazorpayGateway } from "../src/modules/payments/razorpay.gateway.js";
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
let prisma: PrismaClient;
let cartService: CartService;
let ordersService: OrdersService;
let gatewayCreateCalls = 0;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  const couponsService = new CouponsService(prismaService);
  const auditLogService = new AuditLogService(prismaService);
  const ledgerService = new LedgerService();
  const envConfig = {
    razorpayKeyId: "rzp_test_integration",
    razorpayWebhookSecret: "test_webhook_secret_integration",
  } as unknown as EnvConfigService;
  const mockGateway: RazorpayGateway = {
    createOrder: async (input) => {
      gatewayCreateCalls++;
      return {
        id: `order_mock_${input.receipt.slice(0, 8)}_${gatewayCreateCalls}`,
        amountPaise: input.amountPaise,
        currency: input.currency,
        status: "created",
      };
    },
    fetchOrderPayments: async () => [],
    createRefund: async (paymentId, amountPaise) => ({
      id: `rfnd_mock_${paymentId.slice(0, 8)}`,
      paymentId,
      amountPaise,
      currency: "INR",
      status: "processed",
    }),
  };
  const paymentsService = new PaymentsService(
    prismaService,
    envConfig,
    ledgerService,
    auditLogService,
    mockGateway,
  );
  cartService = new CartService(prismaService);
  ordersService = new OrdersService(
    prismaService,
    couponsService,
    auditLogService,
    paymentsService,
  );
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("Checkout concurrency, multi-vendor split & idempotency (PostgreSQL 16)", () => {
  it("splits multi-vendor cart into 1 Order + 2 SubOrders with coupon, snapshot & audit log", async () => {
    const city = await createTestCity(prisma);
    const pincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
    await prisma.serviceablePincode.create({
      data: { pincode, cityId: city.id, areaName: "Malviya Nagar", isServiceable: true },
    });

    const sellerA = await createTestSeller(prisma, city.id);
    const sellerB = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);

    const pA = await createTestProductWithVariant(prisma, {
      sellerId: sellerA.seller.id,
      categoryId: category.id,
      mrpPaise: 120000n,
      pricePaise: 100000n,
      stockQuantity: 5,
    });
    const pB = await createTestProductWithVariant(prisma, {
      sellerId: sellerB.seller.id,
      categoryId: category.id,
      mrpPaise: 60000n,
      pricePaise: 50000n,
      stockQuantity: 5,
    });

    const couponCode = `SAVE${randomUUID().slice(0, 6).toUpperCase()}`;
    await prisma.coupon.create({
      data: {
        code: couponCode,
        discountType: "PERCENTAGE",
        discountValue: 1000n, // 10%
        maxDiscountPaise: 12000n,
        minOrderPaise: 100000n,
      },
    });

    const user = await prisma.user.create({
      data: {
        email: `buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Buyer One",
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: user.id,
        cityId: city.id,
        label: "Home",
        recipientName: "Buyer One",
        recipientPhone: "9876543210",
        line1: "42 Malviya Nagar",
        pincode,
        isDefault: true,
      },
    });

    await cartService.addItem(user.id, pA.variant.id, 1); // 100000
    await cartService.addItem(user.id, pB.variant.id, 1); // 50000 -> subtotal 150000, 10% = 15000 capped to 12000

    const idemKey = `idem-${randomUUID()}`;
    const result = await ordersService.checkout(
      { userId: user.id, role: "CUSTOMER" },
      { addressId: address.id, couponCode },
      idemKey,
      "127.0.0.1",
    );

    assert.equal(result.replayed, false);
    assert.equal(result.order.subtotalPaise, "150000");
    assert.equal(result.order.discountPaise, "12000");
    assert.equal(result.order.totalPaise, "138000");
    assert.equal(result.order.subOrders.length, 2);
    assert.equal(result.razorpay.amountPaise, "138000");
    assert.equal(result.razorpay.currency, "INR");
    assert.equal(result.razorpay.keyId, "rzp_test_integration");
    assert.ok(result.razorpay.razorpayOrderId.startsWith("order_mock_"));

    const paymentRow = await prisma.payment.findFirst({
      where: { orderId: result.order.id },
    });
    assert.ok(paymentRow);
    assert.equal(paymentRow.status, "PENDING");
    assert.equal(paymentRow.amountPaise, 138000n);
    assert.equal(paymentRow.providerOrderId, result.razorpay.razorpayOrderId);

    // Cart cleared
    assert.equal((await cartService.getCart(user.id)).itemCount, 0);

    // Audit row exists
    const audit = await prisma.auditLog.findFirst({
      where: { entityId: result.order.id, action: "ORDER_CHECKOUT_CREATED" },
    });
    assert.ok(audit);

    // Idempotency replay returns exact same order and Razorpay order without deducting stock again
    const callsBeforeReplay = gatewayCreateCalls;
    const replay = await ordersService.checkout(
      { userId: user.id, role: "CUSTOMER" },
      { addressId: address.id, couponCode },
      idemKey,
      "127.0.0.1",
    );
    assert.equal(replay.replayed, true);
    assert.equal(replay.order.id, result.order.id);
    assert.equal(replay.razorpay.razorpayOrderId, result.razorpay.razorpayOrderId);
    assert.equal(gatewayCreateCalls, callsBeforeReplay);
    assert.equal(
      (await prisma.productVariant.findUnique({ where: { id: pA.variant.id } }))?.stockQuantity,
      4,
    );
  });

  it("allows exactly 1 of 5 parallel checkouts on stock_quantity = 1 (SELECT ... FOR UPDATE)", async () => {
    const city = await createTestCity(prisma);
    const pincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
    await prisma.serviceablePincode.create({
      data: { pincode, cityId: city.id, areaName: "Vaishali Nagar", isServiceable: true },
    });

    const seller = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);
    const { variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 45000n,
      stockQuantity: 1,
    });

    const contenders = await Promise.all(
      Array.from({ length: 5 }, async (_, idx) => {
        const user = await prisma.user.create({
          data: {
            email: `race-${idx}-${randomUUID().slice(0, 8)}@petshelf.test`,
            passwordHash: "hash",
            fullName: `Racer ${idx}`,
          },
        });
        const address = await prisma.address.create({
          data: {
            userId: user.id,
            cityId: city.id,
            label: "Home",
            recipientName: `Racer ${idx}`,
            recipientPhone: "9876543210",
            line1: "Vaishali Nagar 1",
            pincode,
            isDefault: true,
          },
        });
        await cartService.addItem(user.id, variant.id, 1);
        return { user, address };
      }),
    );

    const outcomes = await Promise.allSettled(
      contenders.map(({ user, address }) =>
        ordersService.checkout(
          { userId: user.id, role: "CUSTOMER" },
          { addressId: address.id },
          `race-idem-${randomUUID()}`,
          "127.0.0.1",
        ),
      ),
    );

    const succeeded = outcomes.filter((o) => o.status === "fulfilled");
    const failed = outcomes.filter((o) => o.status === "rejected");

    assert.equal(succeeded.length, 1, `Expected 1 winner, got ${succeeded.length}`);
    assert.equal(failed.length, 4, `Expected 4 rejections, got ${failed.length}`);
    for (const rejection of failed) {
      assert.ok(
        rejection.reason instanceof ConflictException,
        `Expected ConflictException, got ${String(rejection.reason)}`,
      );
    }

    const finalVariant = await prisma.productVariant.findUnique({ where: { id: variant.id } });
    assert.equal(finalVariant?.stockQuantity, 0);
  });
});
