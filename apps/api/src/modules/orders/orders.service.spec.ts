import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, UnprocessableEntityException } from "@nestjs/common";
import { CheckoutSchema } from "@petshelf/shared-types";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import type { CouponsService } from "../cart/coupons.service.js";
import type { PaymentsService } from "../payments/payments.service.js";
import { OrdersService } from "./orders.service.js";

describe("OrdersService", () => {
  it("strips client-supplied prices, discounts, and totals via CheckoutSchema", () => {
    const parsed = CheckoutSchema.parse({
      addressId: "11111111-1111-4111-8111-111111111111",
      couponCode: "SAVE10",
      totalPaise: 1,
      discountPaise: 999999,
      pricePaise: 0,
    });
    assert.equal("totalPaise" in parsed, false);
    assert.equal("discountPaise" in parsed, false);
    assert.equal("pricePaise" in parsed, false);
  });

  it("rejects missing or short Idempotency-Key with 400", async () => {
    const service = new OrdersService(
      {} as PrismaService,
      {} as CouponsService,
      {} as AuditLogService,
      {} as PaymentsService,
    );
    await assert.rejects(
      () =>
        service.checkout(
          { userId: "u1", role: "CUSTOMER" },
          { addressId: "11111111-1111-4111-8111-111111111111" },
          undefined,
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
    await assert.rejects(
      () =>
        service.checkout(
          { userId: "u1", role: "CUSTOMER" },
          { addressId: "11111111-1111-4111-8111-111111111111" },
          "short",
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it("rejects unserviceable pincode (422) and empty cart (400)", async () => {
    const mkService = (serviceable: boolean) => {
      const tx = {
        address: {
          findFirst: async () => ({
            id: "addr-1",
            userId: "u1",
            cityId: "city-1",
            pincode: "999999",
          }),
        },
        serviceablePincode: {
          findUnique: async () =>
            serviceable
              ? { id: "pin-1", cityId: "city-1", areaName: "MI Road", isServiceable: true }
              : null,
        },
        cart: { findUnique: async () => ({ id: "cart-1", items: [] }) },
      };
      const prisma = {
        order: { findUnique: async () => null },
        $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
      } as unknown as PrismaService;
      return new OrdersService(
        prisma,
        {} as CouponsService,
        {} as AuditLogService,
        {} as PaymentsService,
      );
    };

    await assert.rejects(
      () =>
        mkService(false).checkout(
          { userId: "u1", role: "CUSTOMER" },
          { addressId: "addr-1" },
          "idem-key-123456",
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );
    await assert.rejects(
      () =>
        mkService(true).checkout(
          { userId: "u1", role: "CUSTOMER" },
          { addressId: "addr-1" },
          "idem-key-123456",
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it("creates the Razorpay order strictly after the DB transaction commits", async () => {
    const callOrder: string[] = [];
    const tx = {
      address: {
        findFirst: async () => ({
          id: "addr-1",
          userId: "u1",
          cityId: "city-1",
          label: "Home",
          recipientName: "Buyer",
          recipientPhone: "9876543210",
          line1: "Line 1",
          line2: null,
          landmark: null,
          pincode: "302017",
        }),
      },
      serviceablePincode: {
        findUnique: async () => ({
          id: "pin-1",
          cityId: "city-1",
          areaName: "Malviya Nagar",
          isServiceable: true,
        }),
      },
      cart: {
        findUnique: async () => ({
          id: "cart-1",
          items: [
            {
              variantId: "var-1",
              quantity: 1,
              variant: {
                product: {
                  id: "prod-1",
                  title: "Dog Food",
                  sellerId: "sel-1",
                  seller: { id: "sel-1", commissionBps: 1200 },
                },
              },
            },
          ],
        }),
      },
      $queryRaw: async () => [
        {
          id: "var-1",
          product_id: "prod-1",
          sku: "SKU-1",
          variant_name: "3 kg",
          mrp_paise: 120000n,
          price_paise: 100000n,
          stock_quantity: 5,
          is_active: true,
        },
      ],
      productVariant: { update: async () => ({}) },
      sellerServiceArea: { findUnique: async () => null },
      order: {
        create: async () => ({
          id: "ord-1",
          orderNumber: "PS-2026-TEST0001",
          status: "PENDING_PAYMENT",
          idempotencyKey: "idem-order-lock-test",
          subtotalPaise: 100000n,
          deliveryFeePaise: 0n,
          discountPaise: 0n,
          totalPaise: 100000n,
          couponCode: null,
          addressSnapshot: {},
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          subOrders: [],
          payments: [],
        }),
      },
      payment: {
        create: async (args: { data: { providerOrderId: string; status: string } }) => {
          assert.equal(args.data.providerOrderId, "pending:ord-1");
          assert.equal(args.data.status, "PENDING");
          return { id: "pay-1" };
        },
      },
      cartItem: { deleteMany: async () => ({ count: 1 }) },
    };
    const prisma = {
      order: { findUnique: async () => null },
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => {
        callOrder.push("tx:start");
        const result = await fn(tx);
        callOrder.push("tx:commit");
        return result;
      },
    } as unknown as PrismaService;
    const auditLogService = {
      record: async () => undefined,
    } as unknown as AuditLogService;
    const paymentsService = {
      keyId: "rzp_test_unit",
      createGatewayOrderForOrder: async (input: {
        id: string;
        totalPaise: bigint;
        paymentId: string;
      }) => {
        callOrder.push("razorpay:createOrder");
        assert.equal(input.id, "ord-1");
        assert.equal(input.totalPaise, 100000n);
        assert.equal(input.paymentId, "pay-1");
        return {
          razorpayOrderId: "order_rzp_123",
          amountPaise: "100000",
          currency: "INR",
          keyId: "rzp_test_unit",
        };
      },
    } as unknown as PaymentsService;

    const service = new OrdersService(
      prisma,
      {} as CouponsService,
      auditLogService,
      paymentsService,
    );
    const result = await service.checkout(
      { userId: "u1", role: "CUSTOMER" },
      { addressId: "addr-1" },
      "idem-order-lock-test",
      "127.0.0.1",
    );

    assert.deepEqual(callOrder, ["tx:start", "tx:commit", "razorpay:createOrder"]);
    assert.equal(result.replayed, false);
    assert.deepEqual(result.razorpay, {
      razorpayOrderId: "order_rzp_123",
      amountPaise: "100000",
      currency: "INR",
      keyId: "rzp_test_unit",
    });
  });

  it("replays existing Razorpay order details on idempotent checkout without calling gateway again", async () => {
    let gatewayCalls = 0;
    const prisma = {
      order: {
        findUnique: async () => ({
          id: "ord-1",
          userId: "u1",
          orderNumber: "PS-2026-TEST0001",
          status: "PENDING_PAYMENT",
          idempotencyKey: "idem-replay-1234",
          subtotalPaise: 100000n,
          deliveryFeePaise: 0n,
          discountPaise: 0n,
          totalPaise: 100000n,
          couponCode: null,
          addressSnapshot: {},
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          subOrders: [],
          payments: [
            {
              id: "pay-1",
              providerOrderId: "order_existing_999",
              amountPaise: 100000n,
              currency: "INR",
            },
          ],
        }),
      },
    } as unknown as PrismaService;
    const paymentsService = {
      keyId: "rzp_test_unit",
      createGatewayOrderForOrder: async () => {
        gatewayCalls++;
        throw new Error("Should not be called on replay");
      },
    } as unknown as PaymentsService;

    const service = new OrdersService(
      prisma,
      {} as CouponsService,
      {} as AuditLogService,
      paymentsService,
    );
    const result = await service.checkout(
      { userId: "u1", role: "CUSTOMER" },
      { addressId: "addr-1" },
      "idem-replay-1234",
      "127.0.0.1",
    );

    assert.equal(result.replayed, true);
    assert.equal(gatewayCalls, 0);
    assert.equal(result.razorpay.razorpayOrderId, "order_existing_999");
    assert.equal(result.razorpay.keyId, "rzp_test_unit");
  });
});
