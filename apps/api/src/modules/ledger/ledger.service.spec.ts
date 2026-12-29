import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Prisma } from "@prisma/client";
import {
  LedgerService,
  computeSubOrderCommissionSplit,
  computeSubOrderLedgerAllocation,
  type LedgerEntryDraft,
} from "./ledger.service.js";

function sumByDirection(entries: readonly LedgerEntryDraft[]) {
  let debit = 0n;
  let credit = 0n;
  for (const entry of entries) {
    if (entry.direction === "DEBIT") {
      debit += entry.amountPaise;
    } else {
      credit += entry.amountPaise;
    }
  }
  return { debit, credit };
}

describe("LedgerService", () => {
  const service = new LedgerService();

  it("computes exact commission_bps splits with zero paise drift", () => {
    assert.deepEqual(computeSubOrderCommissionSplit(10001n, 1233), {
      commissionPaise: 1233n,
      sellerNetPaise: 8768n,
    });
    assert.deepEqual(computeSubOrderCommissionSplit(100000n, 0), {
      commissionPaise: 0n,
      sellerNetPaise: 100000n,
    });
    assert.deepEqual(computeSubOrderCommissionSplit(100000n, 10000), {
      commissionPaise: 100000n,
      sellerNetPaise: 0n,
    });
    assert.throws(() => computeSubOrderCommissionSplit(-1n, 1200));
    assert.throws(() => computeSubOrderCommissionSplit(100n, 10001));
    assert.throws(() => computeSubOrderCommissionSplit(100n, 12.5));

    // Commission applies strictly to subtotalPaise; deliveryFeePaise passes through to sellerPayablePaise
    assert.deepEqual(computeSubOrderLedgerAllocation(100001n, 4900n, 1233), {
      commissionPaise: 12330n,
      sellerPayablePaise: 92571n,
      subOrderTotalPaise: 104901n,
    });
    assert.throws(() => computeSubOrderLedgerAllocation(100n, -1n, 1200));
  });

  it("assertBalanced rejects empty, non-positive, and unbalanced entry sets", () => {
    assert.throws(() => service.assertBalanced([]));

    assert.throws(() =>
      service.assertBalanced([
        {
          transactionGroupId: "g1",
          orderId: "o1",
          subOrderId: null,
          sellerId: null,
          accountType: "CUSTOMER_PAYMENT",
          direction: "DEBIT",
          amountPaise: 0n,
          description: "zero debit",
        },
      ]),
    );

    assert.throws(() =>
      service.assertBalanced([
        {
          transactionGroupId: "g1",
          orderId: "o1",
          subOrderId: null,
          sellerId: null,
          accountType: "CUSTOMER_PAYMENT",
          direction: "DEBIT",
          amountPaise: 1000n,
          description: "debit",
        },
        {
          transactionGroupId: "g1",
          orderId: "o1",
          subOrderId: null,
          sellerId: null,
          accountType: "ESCROW_HOLDING",
          direction: "CREDIT",
          amountPaise: 999n,
          description: "short credit",
        },
      ]),
    );
  });

  it("records balanced multi-vendor payment capture entries even with coupon discount", async () => {
    let persisted: Array<Record<string, unknown>> = [];
    const tx = {
      ledgerEntry: {
        createMany: async (args: { data: Array<Record<string, unknown>> }) => {
          persisted = args.data;
          return { count: args.data.length };
        },
      },
    } as unknown as Prisma.TransactionClient;

    // Subtotal A = 100001 (+4900 delivery), Subtotal B = 50000 (+9900 delivery)
    // Coupon reduces captured payment to 152801
    const entries = await service.recordPaymentCaptured(tx, {
      orderId: "ord-1",
      paymentAmountPaise: 152801n,
      subOrders: [
        {
          subOrderId: "sub-a",
          sellerId: "sel-a",
          subtotalPaise: 100001n,
          deliveryFeePaise: 4900n,
          commissionBps: 1200,
        },
        {
          subOrderId: "sub-b",
          sellerId: "sel-b",
          subtotalPaise: 50000n,
          deliveryFeePaise: 9900n,
          commissionBps: 1500,
        },
      ],
    });

    const { debit, credit } = sumByDirection(entries);
    assert.equal(debit, credit);
    assert.equal(debit, 152801n + 104901n + 59900n);
    assert.equal(persisted.length, entries.length);

    const subACommission = entries.find(
      (e) => e.subOrderId === "sub-a" && e.accountType === "PLATFORM_COMMISSION",
    );
    const subAPayable = entries.find(
      (e) => e.subOrderId === "sub-a" && e.accountType === "SELLER_PAYABLE",
    );
    assert.equal(subACommission?.amountPaise, 12000n); // 12% of 100001 (NOT 104901)
    assert.equal(subAPayable?.amountPaise, 92901n); // (100001 - 12000) + 4900
  });

  it("records balanced refund reversal entries mirroring commission-on-subtotal split", async () => {
    let persistedCount = 0;
    const tx = {
      ledgerEntry: {
        createMany: async (args: { data: unknown[] }) => {
          persistedCount = args.data.length;
          return { count: persistedCount };
        },
      },
    } as unknown as Prisma.TransactionClient;

    const entries = await service.recordRefundProcessed(tx, {
      orderId: "ord-1",
      refundAmountPaise: 104900n,
      subOrders: [
        {
          subOrderId: "sub-a",
          sellerId: "sel-a",
          subtotalPaise: 100000n,
          deliveryFeePaise: 4900n,
          commissionBps: 1200,
        },
      ],
    });

    const { debit, credit } = sumByDirection(entries);
    assert.equal(debit, credit);
    assert.equal(debit, 209800n);
    assert.equal(persistedCount, 5);
    assert.equal(entries.find((e) => e.accountType === "PLATFORM_COMMISSION")?.amountPaise, 12000n);
    assert.equal(entries.find((e) => e.accountType === "SELLER_PAYABLE")?.amountPaise, 92900n);
  });

  it("exposes no update, delete, or truncate mutation methods", () => {
    const proto = Object.getOwnPropertyNames(LedgerService.prototype);
    for (const method of proto) {
      assert.equal(
        /update|delete|remove|upsert|truncate/i.test(method),
        false,
        `Unexpected mutation method on LedgerService: ${method}`,
      );
    }
  });
});
