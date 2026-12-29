import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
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
let settlementsService: SettlementsService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  settlementsService = new SettlementsService(
    prismaService,
    new LedgerService(),
    new AuditLogService(prismaService),
  );
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("SettlementsService integration (0007_settlements, PostgreSQL 16)", () => {
  it("settles only eligible DELIVERED sub-orders past return window, balances ledger, and is idempotent", async () => {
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
        email: `stl-buyer-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Settlement Buyer",
      },
    });

    const now = new Date("2026-06-20T20:30:00.000Z");
    const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    const makeOrderWithSubOrder = async (opts: {
      sellerId: string;
      variantId: string;
      subtotalPaise: bigint;
      deliveryFeePaise: bigint;
      commissionBps: number;
      commissionPaise: bigint;
      sellerNetPaise: bigint;
      subOrderStatus: "DELIVERED" | "SHIPPED";
      deliveredAt: Date | null;
      paymentStatus: "CAPTURED" | "PARTIALLY_REFUNDED";
    }) => {
      const total = opts.subtotalPaise + opts.deliveryFeePaise;
      const order = await prisma.order.create({
        data: {
          orderNumber: `PS-STL-${randomUUID().slice(0, 8)}`,
          userId: buyer.id,
          cityId: city.id,
          idempotencyKey: `stl-idem-${randomUUID()}`,
          status: "CONFIRMED",
          subtotalPaise: opts.subtotalPaise,
          deliveryFeePaise: opts.deliveryFeePaise,
          discountPaise: 0n,
          totalPaise: total,
          addressSnapshot: { pincode: "302017" },
          payments: {
            create: {
              provider: "RAZORPAY",
              providerOrderId: `rzp_stl_${randomUUID().slice(0, 8)}`,
              amountPaise: total,
              currency: "INR",
              status: opts.paymentStatus,
            },
          },
          subOrders: {
            create: {
              subOrderNumber: `SUB-STL-${randomUUID().slice(0, 8)}`,
              sellerId: opts.sellerId,
              status: opts.subOrderStatus,
              subtotalPaise: opts.subtotalPaise,
              deliveryFeePaise: opts.deliveryFeePaise,
              commissionBps: opts.commissionBps,
              commissionPaise: opts.commissionPaise,
              sellerNetPaise: opts.sellerNetPaise,
              deliveredAt: opts.deliveredAt,
              items: {
                create: {
                  variantId: opts.variantId,
                  productTitle: "Test Item",
                  variantName: "Default",
                  sku: `SKU-${randomUUID().slice(0, 6)}`,
                  quantity: 1,
                  unitMrpPaise: opts.subtotalPaise,
                  unitPricePaise: opts.subtotalPaise,
                  lineTotalPaise: opts.subtotalPaise,
                },
              },
            },
          },
        },
        include: { subOrders: true },
      });
      return { order, subOrder: order.subOrders[0]! };
    };

    // Eligible: Seller A delivered 8d ago (comm=12330, net=(100001-12330)+4900=92571)
    const eligibleA = await makeOrderWithSubOrder({
      sellerId: sellerA.seller.id,
      variantId: pA.variant.id,
      subtotalPaise: 100001n,
      deliveryFeePaise: 4900n,
      commissionBps: 1233,
      commissionPaise: 12330n,
      sellerNetPaise: 87671n,
      subOrderStatus: "DELIVERED",
      deliveredAt: eightDaysAgo,
      paymentStatus: "CAPTURED",
    });

    // Eligible: Seller B delivered 10d ago (comm=7500, net=(50000-7500)+9900=52400)
    const eligibleB = await makeOrderWithSubOrder({
      sellerId: sellerB.seller.id,
      variantId: pB.variant.id,
      subtotalPaise: 50000n,
      deliveryFeePaise: 9900n,
      commissionBps: 1500,
      commissionPaise: 7500n,
      sellerNetPaise: 42500n,
      subOrderStatus: "DELIVERED",
      deliveredAt: tenDaysAgo,
      paymentStatus: "CAPTURED",
    });

    // Ineligible 1: inside 7-day return window (delivered 3d ago)
    await makeOrderWithSubOrder({
      sellerId: sellerA.seller.id,
      variantId: pA.variant.id,
      subtotalPaise: 100001n,
      deliveryFeePaise: 0n,
      commissionBps: 1233,
      commissionPaise: 12330n,
      sellerNetPaise: 87671n,
      subOrderStatus: "DELIVERED",
      deliveredAt: threeDaysAgo,
      paymentStatus: "CAPTURED",
    });

    // Ineligible 2: not DELIVERED yet
    await makeOrderWithSubOrder({
      sellerId: sellerA.seller.id,
      variantId: pA.variant.id,
      subtotalPaise: 100001n,
      deliveryFeePaise: 0n,
      commissionBps: 1233,
      commissionPaise: 12330n,
      sellerNetPaise: 87671n,
      subOrderStatus: "SHIPPED",
      deliveredAt: null,
      paymentStatus: "CAPTURED",
    });

    // Ineligible 3: parent order has PARTIALLY_REFUNDED payment
    await makeOrderWithSubOrder({
      sellerId: sellerA.seller.id,
      variantId: pA.variant.id,
      subtotalPaise: 100001n,
      deliveryFeePaise: 0n,
      commissionBps: 1233,
      commissionPaise: 12330n,
      sellerNetPaise: 87671n,
      subOrderStatus: "DELIVERED",
      deliveredAt: tenDaysAgo,
      paymentStatus: "PARTIALLY_REFUNDED",
    });

    const first = await settlementsService.calculateWeeklySettlements(now, 7);
    assert.equal(first.settlementsCreated, 2);
    assert.equal(first.subOrdersSettled, 2);
    assert.equal(first.totalGrossPaise, 104901n + 59900n);
    assert.equal(first.totalCommissionPaise, 12330n + 7500n);
    assert.equal(first.totalNetPayablePaise, 92571n + 52400n);

    const stlA = await prisma.settlement.findFirst({
      where: { sellerId: sellerA.seller.id },
      include: { items: true },
    });
    const stlB = await prisma.settlement.findFirst({
      where: { sellerId: sellerB.seller.id },
      include: { items: true },
    });
    assert.ok(stlA && stlB);
    assert.equal(stlA.items.length, 1);
    assert.equal(stlA.items[0]?.subOrderId, eligibleA.subOrder.id);
    assert.equal(stlA.netPayablePaise, 92571n);
    assert.equal(stlB.items.length, 1);
    assert.equal(stlB.items[0]?.subOrderId, eligibleB.subOrder.id);
    assert.equal(stlB.netPayablePaise, 52400n);

    // Balanced ledger entries globally and per order_id
    const global = await prisma.$queryRaw<Array<{ direction: string; total: string }>>`
      SELECT direction::text AS direction, SUM(amount_paise)::text AS total
      FROM ledger_entries
      GROUP BY direction
    `;
    const debit = BigInt(global.find((r) => r.direction === "DEBIT")?.total ?? "0");
    const credit = BigInt(global.find((r) => r.direction === "CREDIT")?.total ?? "0");
    assert.equal(debit, 92571n + 52400n);
    assert.equal(debit, credit);

    const perOrder = await prisma.$queryRaw<Array<{ order_id: string; net: string }>>`
      SELECT order_id, SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END)::text AS net
      FROM ledger_entries
      GROUP BY order_id
    `;
    for (const row of perOrder) {
      assert.equal(row.net, "0");
    }

    // Idempotent second run produces zero duplicates
    const second = await settlementsService.calculateWeeklySettlements(now, 7);
    assert.equal(second.settlementsCreated, 0);
    assert.equal(second.subOrdersSettled, 0);
    assert.equal(await prisma.settlement.count(), 2);

    // DB UNIQUE(sub_order_id) blocks double settlement even if attempted directly
    await assert.rejects(
      () =>
        prisma.settlementItem.create({
          data: {
            settlementId: stlA.id,
            subOrderId: eligibleA.subOrder.id,
            grossPaise: 104901n,
            commissionPaise: 12330n,
            netPayablePaise: 92571n,
          },
        }),
      (err: unknown) =>
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "P2002",
    );
  });
});
