import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { computeSubOrderLedgerAllocation } from "./ledger.service.js";

export type ReconciliationAnomalyCode =
  | "GLOBAL_IMBALANCE"
  | "ORDER_IMBALANCE"
  | "TRANSACTION_GROUP_IMBALANCE"
  | "MISSING_PAYMENT_LEDGER"
  | "PAYMENT_LEDGER_MISMATCH"
  | "MISSING_REFUND_LEDGER"
  | "SETTLEMENT_MISMATCH"
  | "SETTLEMENT_NEGATIVE_PAYABLE"
  | "DOUBLE_SETTLED_SUB_ORDER"
  | "SETTLEMENT_LEDGER_MISSING"
  | "SETTLEMENT_LEDGER_MISMATCH";

export interface ReconciliationAnomaly {
  code: ReconciliationAnomalyCode;
  entityId: string;
  details: string;
}

export interface ReconciliationReport {
  balanced: boolean;
  totalDebitsPaise: string;
  totalCreditsPaise: string;
  discrepancyPaise: string;
  checkedPayments: number;
  checkedSettlements: number;
  anomalies: ReconciliationAnomaly[];
}

interface DirectionTotalRow {
  direction: string;
  total: bigint | string;
}

interface NetBalanceRow {
  entity_id: string | null;
  net: bigint | string;
}

interface PaymentLedgerRow {
  order_id: string;
  captured_debit: bigint | string;
  refund_credit: bigint | string;
}

interface SettlementLedgerRow {
  sub_order_id: string;
  payout_credit: bigint | string;
}

function toBigInt(value: bigint | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  return typeof value === "bigint" ? value : BigInt(value);
}

/**
 * Read-only paise-exact ledger, payment, and settlement reconciliation verifier.
 * Uses pure `BigInt` integer-paise math across all checks (zero floating-point math).
 */
@Injectable()
export class LedgerReconciliationService {
  constructor(private readonly prisma: PrismaService) {}

  async reconcile(): Promise<ReconciliationReport> {
    const anomalies: ReconciliationAnomaly[] = [];

    // 1. Global Double-Entry Check (SUM(DEBIT) === SUM(CREDIT))
    const directionTotals = await this.prisma.$queryRaw<DirectionTotalRow[]>`
      SELECT direction::text AS direction, SUM(amount_paise)::bigint AS total
      FROM ledger_entries
      GROUP BY direction
    `;
    let totalDebitsPaise = 0n;
    let totalCreditsPaise = 0n;
    for (const row of directionTotals) {
      if (row.direction === "DEBIT") totalDebitsPaise += toBigInt(row.total);
      else if (row.direction === "CREDIT") totalCreditsPaise += toBigInt(row.total);
    }

    const discrepancyPaise = totalDebitsPaise - totalCreditsPaise;
    if (discrepancyPaise !== 0n) {
      anomalies.push({
        code: "GLOBAL_IMBALANCE",
        entityId: "ledger_entries",
        details: `Global SUM(DEBIT)=${totalDebitsPaise.toString()} !== SUM(CREDIT)=${totalCreditsPaise.toString()} (diff=${discrepancyPaise.toString()})`,
      });
    }

    // Per order_id balance check
    const orderBalances = await this.prisma.$queryRaw<NetBalanceRow[]>`
      SELECT
        order_id::text AS entity_id,
        SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END)::bigint AS net
      FROM ledger_entries
      WHERE order_id IS NOT NULL
      GROUP BY order_id
      HAVING SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END) <> 0
    `;
    for (const row of orderBalances) {
      anomalies.push({
        code: "ORDER_IMBALANCE",
        entityId: row.entity_id ?? "unknown",
        details: `Order ledger net imbalance=${toBigInt(row.net).toString()} paise`,
      });
    }

    // Per transaction_group_id balance check
    const groupBalances = await this.prisma.$queryRaw<NetBalanceRow[]>`
      SELECT
        transaction_group_id::text AS entity_id,
        SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END)::bigint AS net
      FROM ledger_entries
      GROUP BY transaction_group_id
      HAVING SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE -amount_paise END) <> 0
    `;
    for (const row of groupBalances) {
      anomalies.push({
        code: "TRANSACTION_GROUP_IMBALANCE",
        entityId: row.entity_id ?? "unknown",
        details: `Transaction group net imbalance=${toBigInt(row.net).toString()} paise`,
      });
    }

    // 2. Payment-to-Ledger Parity (CAPTURED / PARTIALLY_REFUNDED / REFUNDED)
    const payments = await this.prisma.payment.findMany({
      where: {
        status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] },
      },
      select: {
        id: true,
        orderId: true,
        amountPaise: true,
        status: true,
      },
    });

    const paymentLedgerRows = await this.prisma.$queryRaw<PaymentLedgerRow[]>`
      SELECT
        order_id::text AS order_id,
        COALESCE(SUM(CASE WHEN account_type = 'CUSTOMER_PAYMENT' AND direction = 'DEBIT' THEN amount_paise ELSE 0 END), 0)::bigint AS captured_debit,
        COALESCE(SUM(CASE WHEN account_type = 'REFUND_OUTFLOW' AND direction = 'CREDIT' THEN amount_paise ELSE 0 END), 0)::bigint AS refund_credit
      FROM ledger_entries
      WHERE order_id IS NOT NULL
      GROUP BY order_id
    `;
    const paymentLedgerByOrder = new Map<string, { capturedDebit: bigint; refundCredit: bigint }>();
    for (const row of paymentLedgerRows) {
      paymentLedgerByOrder.set(row.order_id, {
        capturedDebit: toBigInt(row.captured_debit),
        refundCredit: toBigInt(row.refund_credit),
      });
    }

    const totalCapturedByOrder = new Map<string, bigint>();
    for (const payment of payments) {
      totalCapturedByOrder.set(
        payment.orderId,
        (totalCapturedByOrder.get(payment.orderId) ?? 0n) + payment.amountPaise,
      );
    }

    const checkedOrders = new Set<string>();
    for (const payment of payments) {
      if (checkedOrders.has(payment.orderId)) {
        continue;
      }
      checkedOrders.add(payment.orderId);

      const ledger = paymentLedgerByOrder.get(payment.orderId);
      const expectedCaptured = totalCapturedByOrder.get(payment.orderId) ?? 0n;

      if (!ledger || ledger.capturedDebit === 0n) {
        anomalies.push({
          code: "MISSING_PAYMENT_LEDGER",
          entityId: payment.id,
          details: `Order ${payment.orderId} has ${payment.status} payment (${expectedCaptured.toString()} paise) with no CUSTOMER_PAYMENT debit entry`,
        });
        continue;
      }

      if (ledger.capturedDebit !== expectedCaptured) {
        anomalies.push({
          code: "PAYMENT_LEDGER_MISMATCH",
          entityId: payment.id,
          details: `Order ${payment.orderId} expected CUSTOMER_PAYMENT=${expectedCaptured.toString()} paise, found ${ledger.capturedDebit.toString()} paise`,
        });
      }

      const orderPayments = payments.filter((p) => p.orderId === payment.orderId);
      const allRefunded = orderPayments.every((p) => p.status === "REFUNDED");
      const anyPartial = orderPayments.some((p) => p.status === "PARTIALLY_REFUNDED");

      if (allRefunded) {
        if (ledger.refundCredit === 0n) {
          anomalies.push({
            code: "MISSING_REFUND_LEDGER",
            entityId: payment.id,
            details: `Order ${payment.orderId} is REFUNDED (${expectedCaptured.toString()} paise) with no REFUND_OUTFLOW ledger entry`,
          });
        } else if (ledger.refundCredit !== expectedCaptured) {
          anomalies.push({
            code: "PAYMENT_LEDGER_MISMATCH",
            entityId: payment.id,
            details: `Order ${payment.orderId} expected REFUND_OUTFLOW=${expectedCaptured.toString()} paise, found ${ledger.refundCredit.toString()} paise`,
          });
        }
      } else if (anyPartial) {
        if (ledger.refundCredit === 0n) {
          anomalies.push({
            code: "MISSING_REFUND_LEDGER",
            entityId: payment.id,
            details: `Order ${payment.orderId} is PARTIALLY_REFUNDED with no REFUND_OUTFLOW ledger entry`,
          });
        } else if (ledger.refundCredit >= expectedCaptured) {
          anomalies.push({
            code: "PAYMENT_LEDGER_MISMATCH",
            entityId: payment.id,
            details: `Order ${payment.orderId} is PARTIALLY_REFUNDED but REFUND_OUTFLOW=${ledger.refundCredit.toString()} >= captured=${expectedCaptured.toString()}`,
          });
        }
      }
    }

    // 3. Settlement-to-Ledger Parity
    const settlements = await this.prisma.settlement.findMany({
      include: {
        items: {
          include: {
            subOrder: {
              select: {
                id: true,
                subtotalPaise: true,
                deliveryFeePaise: true,
                commissionBps: true,
              },
            },
          },
        },
      },
    });

    const payoutRows = await this.prisma.$queryRaw<SettlementLedgerRow[]>`
      SELECT
        sub_order_id::text AS sub_order_id,
        COALESCE(SUM(CASE WHEN account_type = 'SETTLEMENT_PAYOUT' AND direction = 'CREDIT' THEN amount_paise ELSE 0 END), 0)::bigint AS payout_credit
      FROM ledger_entries
      WHERE sub_order_id IS NOT NULL
      GROUP BY sub_order_id
    `;
    const payoutBySubOrder = new Map<string, bigint>();
    for (const row of payoutRows) {
      payoutBySubOrder.set(row.sub_order_id, toBigInt(row.payout_credit));
    }

    const seenSubOrderIds = new Map<string, string>();
    for (const settlement of settlements) {
      if (settlement.netPayablePaise < 0n) {
        anomalies.push({
          code: "SETTLEMENT_NEGATIVE_PAYABLE",
          entityId: settlement.id,
          details: `Settlement has negative netPayablePaise=${settlement.netPayablePaise.toString()}`,
        });
      }

      let expectedGross = 0n;
      let expectedCommission = 0n;
      let expectedNetPayable = 0n;
      let ledgerPayoutSum = 0n;

      for (const item of settlement.items) {
        const previousSettlementId = seenSubOrderIds.get(item.subOrderId);
        if (previousSettlementId !== undefined) {
          anomalies.push({
            code: "DOUBLE_SETTLED_SUB_ORDER",
            entityId: item.subOrderId,
            details: `Sub-order appears in both settlement ${previousSettlementId} and ${settlement.id}`,
          });
        } else {
          seenSubOrderIds.set(item.subOrderId, settlement.id);
        }

        const allocation = computeSubOrderLedgerAllocation(
          item.subOrder.subtotalPaise,
          item.subOrder.deliveryFeePaise,
          item.subOrder.commissionBps,
        );
        expectedGross += allocation.subOrderTotalPaise;
        expectedCommission += allocation.commissionPaise;
        expectedNetPayable += allocation.sellerPayablePaise;
        ledgerPayoutSum += payoutBySubOrder.get(item.subOrderId) ?? 0n;
      }

      if (
        settlement.grossPaise !== expectedGross ||
        settlement.commissionPaise !== expectedCommission ||
        settlement.netPayablePaise !== expectedNetPayable
      ) {
        anomalies.push({
          code: "SETTLEMENT_MISMATCH",
          entityId: settlement.id,
          details: `Persisted (gross=${settlement.grossPaise}, comm=${settlement.commissionPaise}, net=${settlement.netPayablePaise}) !== expected (gross=${expectedGross}, comm=${expectedCommission}, net=${expectedNetPayable})`,
        });
      }

      if (settlement.netPayablePaise > 0n && ledgerPayoutSum === 0n) {
        anomalies.push({
          code: "SETTLEMENT_LEDGER_MISSING",
          entityId: settlement.id,
          details: `Settlement netPayablePaise=${settlement.netPayablePaise.toString()} has no SETTLEMENT_PAYOUT ledger entries`,
        });
      } else if (ledgerPayoutSum !== settlement.netPayablePaise) {
        anomalies.push({
          code: "SETTLEMENT_LEDGER_MISMATCH",
          entityId: settlement.id,
          details: `Settlement netPayablePaise=${settlement.netPayablePaise.toString()} !== SETTLEMENT_PAYOUT ledger sum=${ledgerPayoutSum.toString()}`,
        });
      }
    }

    return {
      balanced: anomalies.length === 0 && discrepancyPaise === 0n,
      totalDebitsPaise: totalDebitsPaise.toString(),
      totalCreditsPaise: totalCreditsPaise.toString(),
      discrepancyPaise: discrepancyPaise.toString(),
      checkedPayments: payments.length,
      checkedSettlements: settlements.length,
      anomalies,
    };
  }
}
