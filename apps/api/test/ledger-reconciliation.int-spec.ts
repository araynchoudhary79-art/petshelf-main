import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { LedgerReconciliationService } from "../src/modules/ledger/ledger-reconciliation.service.js";
import { LedgerService } from "../src/modules/ledger/ledger.service.js";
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

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let ledgerService: LedgerService;
let settlementsService: SettlementsService;
let reconciliationService: LedgerReconciliationService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  ledgerService = new LedgerService();
  settlementsService = new SettlementsService(
    prismaService,
    ledgerService,
    new AuditLogService(prismaService),
  );
  reconciliationService = new LedgerReconciliationService(prismaService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("LedgerReconciliationService integration (PostgreSQL 16)", () => {
  it("reports balanced: true with zero anomalies across captured multi-seller payment, refund reversal, and settlement", async () => {
    const city = await createTestCity(prisma);
    const sellerA = await createTestSeller(prisma, city.id);
    const sellerB = await createTestSeller(prisma, city.id);
    await prisma.seller.update({ where: { id: sellerA.seller.id }, data: { commissionBps: 1233 } });
    await prisma.seller.update({ where: { id: sellerB.seller.id }, data: { commissionBps: 1500 } });

    const category = await createTestCategory(prisma);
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
      stockQuantity: 10,
    });

    const buyer = await prisma.user.create({
      data: {
        email: `recon-buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Recon Buyer",
      },
    });

    const now = new Date("2026-06-25T20:30:00.000Z");
    const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

    // Order 1: Multi-seller captured payment (with positive delivery fees), DELIVERED past return window -> settled
    const order1 = await prisma.order.create({
      data: {
        orderNumber: `PS-REC1-${randomUUID().slice(0, 8)}`,
        userId: buyer.id,
        cityId: city.id,
        idempotencyKey: `rec-ord1-${randomUUID()}`,
        status: "CONFIRMED",
        subtotalPaise: 150001n,
        deliveryFeePaise: 14800n,
        discountPaise: 0n,
        totalPaise: 164801n,
        addressSnapshot: { pincode: "302017" },
        payments: {
          create: {
            provider: "RAZORPAY",
            providerOrderId: `rzp_rec1_${randomUUID().slice(0, 8)}`,
            providerPaymentId: `pay_rec1_${randomUUID().slice(0, 8)}`,
            amountPaise: 164801n,
            currency: "INR",
            status: "CAPTURED",
          },
        },
        subOrders: {
          create: [
            {
              subOrderNumber: `SUB-REC1A-${randomUUID().slice(0, 8)}`,
              sellerId: sellerA.seller.id,
              status: "DELIVERED",
              subtotalPaise: 100001n,
              deliveryFeePaise: 4900n,
              commissionBps: 1233,
              commissionPaise: 12330n,
              sellerNetPaise: 87671n,
              deliveredAt: tenDaysAgo,
              items: {
                create: {
                  variantId: pA.variant.id,
                  productTitle: pA.product.title,
                  variantName: pA.variant.variantName,
                  sku: pA.variant.sku,
                  quantity: 1,
                  unitMrpPaise: 120000n,
                  unitPricePaise: 100001n,
                  lineTotalPaise: 100001n,
                },
              },
            },
            {
              subOrderNumber: `SUB-REC1B-${randomUUID().slice(0, 8)}`,
              sellerId: sellerB.seller.id,
              status: "DELIVERED",
              subtotalPaise: 50000n,
              deliveryFeePaise: 9900n,
              commissionBps: 1500,
              commissionPaise: 7500n,
              sellerNetPaise: 42500n,
              deliveredAt: tenDaysAgo,
              items: {
                create: {
                  variantId: pB.variant.id,
                  productTitle: pB.product.title,
                  variantName: pB.variant.variantName,
                  sku: pB.variant.sku,
                  quantity: 1,
                  unitMrpPaise: 60000n,
                  unitPricePaise: 50000n,
                  lineTotalPaise: 50000n,
                },
              },
            },
          ],
        },
      },
      include: { subOrders: true },
    });

    await prisma.$transaction((tx) =>
      ledgerService.recordPaymentCaptured(tx, {
        orderId: order1.id,
        paymentAmountPaise: order1.totalPaise,
        subOrders: order1.subOrders.map((so) => ({
          subOrderId: so.id,
          sellerId: so.sellerId,
          subtotalPaise: so.subtotalPaise,
          deliveryFeePaise: so.deliveryFeePaise,
          commissionBps: so.commissionBps,
        })),
      }),
    );

    const settlementSummary = await settlementsService.calculateWeeklySettlements(now, 7);
    assert.equal(settlementSummary.settlementsCreated, 2);

    // Order 2: Captured payment + full refund reversal
    const order2 = await prisma.order.create({
      data: {
        orderNumber: `PS-REC2-${randomUUID().slice(0, 8)}`,
        userId: buyer.id,
        cityId: city.id,
        idempotencyKey: `rec-ord2-${randomUUID()}`,
        status: "CONFIRMED",
        subtotalPaise: 50000n,
        deliveryFeePaise: 4900n,
        discountPaise: 0n,
        totalPaise: 54900n,
        addressSnapshot: { pincode: "302017" },
        payments: {
          create: {
            provider: "RAZORPAY",
            providerOrderId: `rzp_rec2_${randomUUID().slice(0, 8)}`,
            providerPaymentId: `pay_rec2_${randomUUID().slice(0, 8)}`,
            amountPaise: 54900n,
            currency: "INR",
            status: "REFUNDED",
          },
        },
        subOrders: {
          create: {
            subOrderNumber: `SUB-REC2-${randomUUID().slice(0, 8)}`,
            sellerId: sellerB.seller.id,
            status: "REFUNDED",
            subtotalPaise: 50000n,
            deliveryFeePaise: 4900n,
            commissionBps: 1500,
            commissionPaise: 7500n,
            sellerNetPaise: 42500n,
            items: {
              create: {
                variantId: pB.variant.id,
                productTitle: pB.product.title,
                variantName: pB.variant.variantName,
                sku: pB.variant.sku,
                quantity: 1,
                unitMrpPaise: 60000n,
                unitPricePaise: 50000n,
                lineTotalPaise: 50000n,
              },
            },
          },
        },
      },
      include: { subOrders: true },
    });

    await prisma.$transaction(async (tx) => {
      await ledgerService.recordPaymentCaptured(tx, {
        orderId: order2.id,
        paymentAmountPaise: order2.totalPaise,
        subOrders: order2.subOrders.map((so) => ({
          subOrderId: so.id,
          sellerId: so.sellerId,
          subtotalPaise: so.subtotalPaise,
          deliveryFeePaise: so.deliveryFeePaise,
          commissionBps: so.commissionBps,
        })),
      });
      await ledgerService.recordRefundProcessed(tx, {
        orderId: order2.id,
        refundAmountPaise: order2.totalPaise,
        subOrders: order2.subOrders.map((so) => ({
          subOrderId: so.id,
          sellerId: so.sellerId,
          subtotalPaise: so.subtotalPaise,
          deliveryFeePaise: so.deliveryFeePaise,
          commissionBps: so.commissionBps,
        })),
        description: "Full refund reconciliation check",
      });
    });

    const report = await reconciliationService.reconcile();
    assert.equal(report.balanced, true, JSON.stringify(report.anomalies));
    assert.equal(report.discrepancyPaise, "0");
    assert.equal(report.totalDebitsPaise, report.totalCreditsPaise);
    assert.equal(report.checkedPayments, 2);
    assert.equal(report.checkedSettlements, 2);
    assert.deepEqual(report.anomalies, []);
  });
});
