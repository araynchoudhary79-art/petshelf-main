import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { LedgerAccountType, LedgerDirection, Prisma } from "@prisma/client";

export interface LedgerEntryDraft {
  transactionGroupId: string;
  orderId: string | null;
  subOrderId: string | null;
  sellerId: string | null;
  accountType: LedgerAccountType;
  direction: LedgerDirection;
  amountPaise: bigint;
  description: string;
}

export interface LedgerSubOrderSplitInput {
  subOrderId: string;
  sellerId: string;
  subtotalPaise: bigint;
  deliveryFeePaise: bigint;
  commissionBps: number;
}

export interface RecordPaymentCapturedInput {
  orderId: string;
  paymentAmountPaise: bigint;
  subOrders: LedgerSubOrderSplitInput[];
  transactionGroupId?: string;
}

export interface LedgerSubOrderRefundInput {
  subOrderId: string;
  sellerId: string;
  subtotalPaise: bigint;
  deliveryFeePaise: bigint;
  commissionBps: number;
}

export interface RecordRefundProcessedInput {
  orderId: string;
  refundAmountPaise: bigint;
  subOrders: LedgerSubOrderRefundInput[];
  transactionGroupId?: string;
  description?: string;
}

export interface SettlementPayoutItemInput {
  orderId: string;
  subOrderId: string;
  sellerId: string;
  netPayablePaise: bigint;
}

export interface RecordSettlementPayoutInput {
  settlementId: string;
  items: SettlementPayoutItemInput[];
  transactionGroupId?: string;
}

export interface CommissionSplit {
  commissionPaise: bigint;
  sellerNetPaise: bigint;
}

export interface SubOrderLedgerAllocation {
  commissionPaise: bigint;
  sellerPayablePaise: bigint;
  subOrderTotalPaise: bigint;
}

/**
 * Computes exact integer-paise platform commission and merchandise seller net amounts
 * on `subtotalPaise` using basis points (`10000 bps = 100%`).
 * Guarantees `commissionPaise + sellerNetPaise === subtotalPaise` with zero drift.
 */
export function computeSubOrderCommissionSplit(
  subtotalPaise: bigint,
  commissionBps: number,
): CommissionSplit {
  if (subtotalPaise < 0n) {
    throw new Error("subtotalPaise must be non-negative");
  }
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) {
    throw new Error("commissionBps must be an integer between 0 and 10000");
  }
  const commissionPaise = (subtotalPaise * BigInt(commissionBps)) / 10000n;
  const sellerNetPaise = subtotalPaise - commissionPaise;
  return { commissionPaise, sellerNetPaise };
}

/**
 * Standard PetShelf sub-order ledger allocation:
 * - Platform commission is computed strictly on merchandise `subtotalPaise`
 *   (matching `sub_orders.commission_paise`).
 * - Seller payable receives `(subtotalPaise - commissionPaise) + deliveryFeePaise`.
 * Guarantees `commissionPaise + sellerPayablePaise === subtotalPaise + deliveryFeePaise`.
 */
export function computeSubOrderLedgerAllocation(
  subtotalPaise: bigint,
  deliveryFeePaise: bigint,
  commissionBps: number,
): SubOrderLedgerAllocation {
  if (deliveryFeePaise < 0n) {
    throw new Error("deliveryFeePaise must be non-negative");
  }
  const { commissionPaise, sellerNetPaise } = computeSubOrderCommissionSplit(
    subtotalPaise,
    commissionBps,
  );
  const sellerPayablePaise = sellerNetPaise + deliveryFeePaise;
  const subOrderTotalPaise = subtotalPaise + deliveryFeePaise;
  return { commissionPaise, sellerPayablePaise, subOrderTotalPaise };
}

/**
 * Append-only double-entry financial ledger service.
 * Intentionally exposes NO update, upsert, delete, or truncate methods.
 */
@Injectable()
export class LedgerService {
  assertBalanced(entries: readonly LedgerEntryDraft[]): void {
    if (entries.length === 0) {
      throw new Error("Ledger transaction group must contain at least one entry");
    }

    let debitTotal = 0n;
    let creditTotal = 0n;

    for (const entry of entries) {
      if (entry.amountPaise <= 0n) {
        throw new Error(
          `Ledger entry amount must be strictly positive (got ${entry.amountPaise.toString()} for ${entry.accountType})`,
        );
      }
      if (entry.direction === "DEBIT") {
        debitTotal += entry.amountPaise;
      } else {
        creditTotal += entry.amountPaise;
      }
    }

    if (debitTotal !== creditTotal) {
      throw new Error(
        `Unbalanced ledger entries: SUM(DEBIT)=${debitTotal.toString()} !== SUM(CREDIT)=${creditTotal.toString()}`,
      );
    }
  }

  async recordPaymentCaptured(
    tx: Prisma.TransactionClient,
    input: RecordPaymentCapturedInput,
  ): Promise<LedgerEntryDraft[]> {
    const transactionGroupId = input.transactionGroupId ?? randomUUID();
    const entries: LedgerEntryDraft[] = [];

    if (input.paymentAmountPaise > 0n) {
      entries.push(
        {
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: null,
          sellerId: null,
          accountType: "CUSTOMER_PAYMENT",
          direction: "DEBIT",
          amountPaise: input.paymentAmountPaise,
          description: `Customer payment captured for order ${input.orderId}`,
        },
        {
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: null,
          sellerId: null,
          accountType: "ESCROW_HOLDING",
          direction: "CREDIT",
          amountPaise: input.paymentAmountPaise,
          description: `Captured funds placed in escrow for order ${input.orderId}`,
        },
      );
    }

    for (const subOrder of input.subOrders) {
      const { commissionPaise, sellerPayablePaise, subOrderTotalPaise } =
        computeSubOrderLedgerAllocation(
          subOrder.subtotalPaise,
          subOrder.deliveryFeePaise,
          subOrder.commissionBps,
        );
      if (subOrderTotalPaise <= 0n) {
        continue;
      }

      entries.push({
        transactionGroupId,
        orderId: input.orderId,
        subOrderId: subOrder.subOrderId,
        sellerId: subOrder.sellerId,
        accountType: "ESCROW_HOLDING",
        direction: "DEBIT",
        amountPaise: subOrderTotalPaise,
        description: `Escrow allocation for sub-order ${subOrder.subOrderId}`,
      });

      if (commissionPaise > 0n) {
        entries.push({
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: subOrder.subOrderId,
          sellerId: subOrder.sellerId,
          accountType: "PLATFORM_COMMISSION",
          direction: "CREDIT",
          amountPaise: commissionPaise,
          description: `Platform commission (${subOrder.commissionBps} bps on subtotal) for sub-order ${subOrder.subOrderId}`,
        });
      }

      if (sellerPayablePaise > 0n) {
        entries.push({
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: subOrder.subOrderId,
          sellerId: subOrder.sellerId,
          accountType: "SELLER_PAYABLE",
          direction: "CREDIT",
          amountPaise: sellerPayablePaise,
          description: `Seller payable (net subtotal + delivery fee) for sub-order ${subOrder.subOrderId}`,
        });
      }
    }

    this.assertBalanced(entries);

    await tx.ledgerEntry.createMany({
      data: entries.map((entry) => ({
        transactionGroupId: entry.transactionGroupId,
        orderId: entry.orderId,
        subOrderId: entry.subOrderId,
        sellerId: entry.sellerId,
        accountType: entry.accountType,
        direction: entry.direction,
        amountPaise: entry.amountPaise,
        description: entry.description,
      })),
    });

    return entries;
  }

  async recordRefundProcessed(
    tx: Prisma.TransactionClient,
    input: RecordRefundProcessedInput,
  ): Promise<LedgerEntryDraft[]> {
    const transactionGroupId = input.transactionGroupId ?? randomUUID();
    const label = input.description ?? `Refund processed for order ${input.orderId}`;
    const entries: LedgerEntryDraft[] = [];

    if (input.refundAmountPaise > 0n) {
      entries.push(
        {
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: null,
          sellerId: null,
          accountType: "ESCROW_HOLDING",
          direction: "DEBIT",
          amountPaise: input.refundAmountPaise,
          description: `${label} (escrow release)`,
        },
        {
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: null,
          sellerId: null,
          accountType: "REFUND_OUTFLOW",
          direction: "CREDIT",
          amountPaise: input.refundAmountPaise,
          description: `${label} (customer outflow)`,
        },
      );
    }

    for (const subOrder of input.subOrders) {
      const { commissionPaise, sellerPayablePaise, subOrderTotalPaise } =
        computeSubOrderLedgerAllocation(
          subOrder.subtotalPaise,
          subOrder.deliveryFeePaise,
          subOrder.commissionBps,
        );
      if (subOrderTotalPaise <= 0n) {
        continue;
      }

      if (commissionPaise > 0n) {
        entries.push({
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: subOrder.subOrderId,
          sellerId: subOrder.sellerId,
          accountType: "PLATFORM_COMMISSION",
          direction: "DEBIT",
          amountPaise: commissionPaise,
          description: `Commission reversal (${subOrder.commissionBps} bps on subtotal) for sub-order ${subOrder.subOrderId}`,
        });
      }

      if (sellerPayablePaise > 0n) {
        entries.push({
          transactionGroupId,
          orderId: input.orderId,
          subOrderId: subOrder.subOrderId,
          sellerId: subOrder.sellerId,
          accountType: "SELLER_PAYABLE",
          direction: "DEBIT",
          amountPaise: sellerPayablePaise,
          description: `Seller payable reversal (net subtotal + delivery fee) for sub-order ${subOrder.subOrderId}`,
        });
      }

      entries.push({
        transactionGroupId,
        orderId: input.orderId,
        subOrderId: subOrder.subOrderId,
        sellerId: subOrder.sellerId,
        accountType: "ESCROW_HOLDING",
        direction: "CREDIT",
        amountPaise: subOrderTotalPaise,
        description: `Escrow credit from reversal for sub-order ${subOrder.subOrderId}`,
      });
    }

    this.assertBalanced(entries);

    await tx.ledgerEntry.createMany({
      data: entries.map((entry) => ({
        transactionGroupId: entry.transactionGroupId,
        orderId: entry.orderId,
        subOrderId: entry.subOrderId,
        sellerId: entry.sellerId,
        accountType: entry.accountType,
        direction: entry.direction,
        amountPaise: entry.amountPaise,
        description: entry.description,
      })),
    });

    return entries;
  }

  async recordSettlementPayout(
    tx: Prisma.TransactionClient,
    input: RecordSettlementPayoutInput,
  ): Promise<LedgerEntryDraft[]> {
    const transactionGroupId = input.transactionGroupId ?? randomUUID();
    const entries: LedgerEntryDraft[] = [];

    for (const item of input.items) {
      if (item.netPayablePaise <= 0n) {
        continue;
      }
      entries.push(
        {
          transactionGroupId,
          orderId: item.orderId,
          subOrderId: item.subOrderId,
          sellerId: item.sellerId,
          accountType: "SELLER_PAYABLE",
          direction: "DEBIT",
          amountPaise: item.netPayablePaise,
          description: `Settlement ${input.settlementId} debit seller payable for sub-order ${item.subOrderId}`,
        },
        {
          transactionGroupId,
          orderId: item.orderId,
          subOrderId: item.subOrderId,
          sellerId: item.sellerId,
          accountType: "SETTLEMENT_PAYOUT",
          direction: "CREDIT",
          amountPaise: item.netPayablePaise,
          description: `Settlement ${input.settlementId} payout allocation for sub-order ${item.subOrderId}`,
        },
      );
    }

    this.assertBalanced(entries);

    await tx.ledgerEntry.createMany({
      data: entries.map((entry) => ({
        transactionGroupId: entry.transactionGroupId,
        orderId: entry.orderId,
        subOrderId: entry.subOrderId,
        sellerId: entry.sellerId,
        accountType: entry.accountType,
        direction: entry.direction,
        amountPaise: entry.amountPaise,
        description: entry.description,
      })),
    });

    return entries;
  }
}
