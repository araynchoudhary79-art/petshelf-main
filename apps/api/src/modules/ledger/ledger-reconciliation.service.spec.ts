import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import { LedgerReconciliationService } from "./ledger-reconciliation.service.js";

interface MockReconcileData {
  directionTotals: Array<{ direction: string; total: bigint }>;
  orderBalances?: Array<{ entity_id: string; net: bigint }>;
  groupBalances?: Array<{ entity_id: string; net: bigint }>;
  payments: Array<{ id: string; orderId: string; amountPaise: bigint; status: string }>;
  paymentLedger: Array<{ order_id: string; captured_debit: bigint; refund_credit: bigint }>;
  settlements: Array<{
    id: string;
    grossPaise: bigint;
    commissionPaise: bigint;
    netPayablePaise: bigint;
    items: Array<{
      subOrderId: string;
      subOrder: {
        id: string;
        subtotalPaise: bigint;
        deliveryFeePaise: bigint;
        commissionBps: number;
      };
    }>;
  }>;
  payoutRows: Array<{ sub_order_id: string; payout_credit: bigint }>;
}

function makePrismaMock(data: MockReconcileData): PrismaService {
  let rawIdx = 0;
  const rawResponses = [
    data.directionTotals,
    data.orderBalances ?? [],
    data.groupBalances ?? [],
    data.paymentLedger,
    data.payoutRows,
  ];
  return {
    $queryRaw: async () => rawResponses[rawIdx++] ?? [],
    payment: { findMany: async () => data.payments },
    settlement: { findMany: async () => data.settlements },
  } as unknown as PrismaService;
}

describe("LedgerReconciliationService", () => {
  it("reports balanced: true with zero anomalies for clean capture, refund, and settlement", async () => {
    const service = new LedgerReconciliationService(
      makePrismaMock({
        directionTotals: [
          { direction: "DEBIT", total: 500000n },
          { direction: "CREDIT", total: 500000n },
        ],
        payments: [
          { id: "pay-1", orderId: "ord-1", amountPaise: 104901n, status: "CAPTURED" },
          { id: "pay-2", orderId: "ord-2", amountPaise: 50000n, status: "REFUNDED" },
        ],
        paymentLedger: [
          { order_id: "ord-1", captured_debit: 104901n, refund_credit: 0n },
          { order_id: "ord-2", captured_debit: 50000n, refund_credit: 50000n },
        ],
        settlements: [
          {
            id: "stl-1",
            grossPaise: 104901n,
            commissionPaise: 12330n,
            netPayablePaise: 92571n,
            items: [
              {
                subOrderId: "so-1",
                subOrder: {
                  id: "so-1",
                  subtotalPaise: 100001n,
                  deliveryFeePaise: 4900n,
                  commissionBps: 1233,
                },
              },
            ],
          },
        ],
        payoutRows: [{ sub_order_id: "so-1", payout_credit: 92571n }],
      }),
    );

    const report = await service.reconcile();
    assert.deepEqual(report, {
      balanced: true,
      totalDebitsPaise: "500000",
      totalCreditsPaise: "500000",
      discrepancyPaise: "0",
      checkedPayments: 2,
      checkedSettlements: 1,
      anomalies: [],
    });
  });

  it("detects global, order, and transaction-group imbalances", async () => {
    const service = new LedgerReconciliationService(
      makePrismaMock({
        directionTotals: [
          { direction: "DEBIT", total: 1000n },
          { direction: "CREDIT", total: 950n },
        ],
        orderBalances: [{ entity_id: "ord-bad", net: 50n }],
        groupBalances: [{ entity_id: "grp-bad", net: 50n }],
        payments: [],
        paymentLedger: [],
        settlements: [],
        payoutRows: [],
      }),
    );

    const report = await service.reconcile();
    assert.equal(report.balanced, false);
    assert.equal(report.discrepancyPaise, "50");
    assert.deepEqual(
      report.anomalies.map((a) => a.code),
      ["GLOBAL_IMBALANCE", "ORDER_IMBALANCE", "TRANSACTION_GROUP_IMBALANCE"],
    );
  });

  it("detects missing payment and refund ledger entries", async () => {
    const service = new LedgerReconciliationService(
      makePrismaMock({
        directionTotals: [
          { direction: "DEBIT", total: 50000n },
          { direction: "CREDIT", total: 50000n },
        ],
        payments: [
          { id: "pay-missing", orderId: "ord-missing", amountPaise: 25000n, status: "CAPTURED" },
          { id: "pay-norefund", orderId: "ord-norefund", amountPaise: 50000n, status: "REFUNDED" },
        ],
        paymentLedger: [{ order_id: "ord-norefund", captured_debit: 50000n, refund_credit: 0n }],
        settlements: [],
        payoutRows: [],
      }),
    );

    const report = await service.reconcile();
    assert.equal(report.balanced, false);
    assert.deepEqual(
      report.anomalies.map((a) => a.code),
      ["MISSING_PAYMENT_LEDGER", "MISSING_REFUND_LEDGER"],
    );
  });

  it("detects mismatched, negative, and double-settled settlements", async () => {
    const service = new LedgerReconciliationService(
      makePrismaMock({
        directionTotals: [
          { direction: "DEBIT", total: 0n },
          { direction: "CREDIT", total: 0n },
        ],
        payments: [],
        paymentLedger: [],
        settlements: [
          {
            id: "stl-bad",
            grossPaise: 100000n,
            commissionPaise: 1000n, // Wrong commission
            netPayablePaise: -50n, // Negative payable
            items: [
              {
                subOrderId: "so-dup",
                subOrder: {
                  id: "so-dup",
                  subtotalPaise: 100000n,
                  deliveryFeePaise: 0n,
                  commissionBps: 1000,
                },
              },
            ],
          },
          {
            id: "stl-dup",
            grossPaise: 100000n,
            commissionPaise: 10000n,
            netPayablePaise: 90000n,
            items: [
              {
                subOrderId: "so-dup",
                subOrder: {
                  id: "so-dup",
                  subtotalPaise: 100000n,
                  deliveryFeePaise: 0n,
                  commissionBps: 1000,
                },
              },
            ],
          },
        ],
        payoutRows: [{ sub_order_id: "so-dup", payout_credit: 80000n }],
      }),
    );

    const report = await service.reconcile();
    assert.equal(report.balanced, false);
    const codes = new Set(report.anomalies.map((a) => a.code));
    assert.ok(codes.has("SETTLEMENT_NEGATIVE_PAYABLE"));
    assert.ok(codes.has("SETTLEMENT_MISMATCH"));
    assert.ok(codes.has("DOUBLE_SETTLED_SUB_ORDER"));
    assert.ok(codes.has("SETTLEMENT_LEDGER_MISMATCH"));
  });
});
