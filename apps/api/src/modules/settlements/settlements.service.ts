import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { LedgerService, computeSubOrderLedgerAllocation } from "../ledger/ledger.service.js";

export const DEFAULT_RETURN_WINDOW_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface EligibleSubOrderRow {
  id: string;
  order_id: string;
  seller_id: string;
  subtotal_paise: bigint;
  delivery_fee_paise: bigint;
  commission_bps: number;
  effective_delivered_at: Date;
}

export interface SettlementCalculationSummary {
  settlementsCreated: number;
  subOrdersSettled: number;
  totalGrossPaise: bigint;
  totalCommissionPaise: bigint;
  totalNetPayablePaise: bigint;
  settlementIds: string[];
}

@Injectable()
export class SettlementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Calculates weekly seller settlements for all DELIVERED sub-orders past the
   * return window whose parent orders are paid (not refunded/cancelled) and not
   * yet settled.
   *
   * Locking & idempotency:
   * - Uses `FOR UPDATE OF so SKIP LOCKED` to avoid double-processing across workers.
   * - Excludes already-settled rows via `NOT EXISTS` on `settlement_items` AND
   *   relies on `UNIQUE(sub_order_id)` in PostgreSQL.
   * - Uses pure `BigInt` integer-paise arithmetic via `computeSubOrderLedgerAllocation`
   *   (commission on `subtotal_paise`; seller payable = `(subtotal - commission) + delivery_fee`).
   * - Writes balanced `DEBIT SELLER_PAYABLE` / `CREDIT SETTLEMENT_PAYOUT` ledger rows
   *   per settled sub-order item.
   */
  async calculateWeeklySettlements(
    now: Date = new Date(),
    returnWindowDays: number = DEFAULT_RETURN_WINDOW_DAYS,
  ): Promise<SettlementCalculationSummary> {
    if (!Number.isInteger(returnWindowDays) || returnWindowDays < 0) {
      throw new Error("returnWindowDays must be a non-negative integer");
    }

    const cutoff = new Date(now.getTime() - returnWindowDays * MS_PER_DAY);

    return this.prisma.$transaction(async (tx) => {
      const eligible = await tx.$queryRaw<EligibleSubOrderRow[]>`
        SELECT
          so.id,
          so.order_id,
          so.seller_id,
          so.subtotal_paise,
          so.delivery_fee_paise,
          so.commission_bps,
          COALESCE(so.delivered_at, so.updated_at) AS effective_delivered_at
        FROM sub_orders so
        INNER JOIN orders o ON o.id = so.order_id
        WHERE so.status = 'DELIVERED'
          AND COALESCE(so.delivered_at, so.updated_at) <= ${cutoff}
          AND o.status IN ('CONFIRMED', 'PARTIALLY_FULFILLED', 'COMPLETED')
          AND NOT EXISTS (
            SELECT 1 FROM settlement_items si WHERE si.sub_order_id = so.id
          )
          AND EXISTS (
            SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status = 'CAPTURED'
          )
          AND NOT EXISTS (
            SELECT 1 FROM payments p2
            WHERE p2.order_id = o.id AND p2.status IN ('REFUNDED', 'PARTIALLY_REFUNDED', 'FAILED')
          )
        ORDER BY so.id ASC
        FOR UPDATE OF so SKIP LOCKED
      `;

      if (eligible.length === 0) {
        return {
          settlementsCreated: 0,
          subOrdersSettled: 0,
          totalGrossPaise: 0n,
          totalCommissionPaise: 0n,
          totalNetPayablePaise: 0n,
          settlementIds: [],
        };
      }

      const bySeller = new Map<string, EligibleSubOrderRow[]>();
      for (const row of eligible) {
        const list = bySeller.get(row.seller_id);
        if (list) {
          list.push(row);
        } else {
          bySeller.set(row.seller_id, [row]);
        }
      }

      let settlementsCreated = 0;
      let subOrdersSettled = 0;
      let totalGrossPaise = 0n;
      let totalCommissionPaise = 0n;
      let totalNetPayablePaise = 0n;
      const settlementIds: string[] = [];

      const sortedSellerIds = [...bySeller.keys()].sort();
      for (const sellerId of sortedSellerIds) {
        const rows = bySeller.get(sellerId) ?? [];
        if (rows.length === 0) {
          continue;
        }

        let sellerGrossPaise = 0n;
        let sellerCommissionPaise = 0n;
        let sellerNetPayablePaise = 0n;
        let periodStart = new Date(rows[0]!.effective_delivered_at);

        const itemDrafts: Array<{
          orderId: string;
          subOrderId: string;
          grossPaise: bigint;
          commissionPaise: bigint;
          netPayablePaise: bigint;
        }> = [];

        for (const row of rows) {
          const deliveredAt = new Date(row.effective_delivered_at);
          if (deliveredAt.getTime() < periodStart.getTime()) {
            periodStart = deliveredAt;
          }

          const subtotalPaise = BigInt(row.subtotal_paise);
          const deliveryFeePaise = BigInt(row.delivery_fee_paise);
          const allocation = computeSubOrderLedgerAllocation(
            subtotalPaise,
            deliveryFeePaise,
            row.commission_bps,
          );

          sellerGrossPaise += allocation.subOrderTotalPaise;
          sellerCommissionPaise += allocation.commissionPaise;
          sellerNetPayablePaise += allocation.sellerPayablePaise;

          itemDrafts.push({
            orderId: row.order_id,
            subOrderId: row.id,
            grossPaise: allocation.subOrderTotalPaise,
            commissionPaise: allocation.commissionPaise,
            netPayablePaise: allocation.sellerPayablePaise,
          });
        }

        const settlement = await tx.settlement.create({
          data: {
            sellerId,
            grossPaise: sellerGrossPaise,
            commissionPaise: sellerCommissionPaise,
            netPayablePaise: sellerNetPayablePaise,
            periodStart,
            periodEnd: cutoff,
            status: "PENDING",
          },
        });

        await tx.settlementItem.createMany({
          data: itemDrafts.map((item) => ({
            settlementId: settlement.id,
            subOrderId: item.subOrderId,
            grossPaise: item.grossPaise,
            commissionPaise: item.commissionPaise,
            netPayablePaise: item.netPayablePaise,
          })),
        });

        if (sellerNetPayablePaise > 0n) {
          await this.ledgerService.recordSettlementPayout(tx, {
            settlementId: settlement.id,
            items: itemDrafts.map((item) => ({
              orderId: item.orderId,
              subOrderId: item.subOrderId,
              sellerId,
              netPayablePaise: item.netPayablePaise,
            })),
          });
        }

        await this.auditLogService.record(
          {
            actorRole: "SYSTEM",
            action: "SETTLEMENT_CREATED",
            entityType: "Settlement",
            entityId: settlement.id,
            metadata: {
              sellerId,
              subOrderCount: itemDrafts.length,
              grossPaise: sellerGrossPaise.toString(),
              commissionPaise: sellerCommissionPaise.toString(),
              netPayablePaise: sellerNetPayablePaise.toString(),
              periodStart: periodStart.toISOString(),
              periodEnd: cutoff.toISOString(),
            },
          },
          tx,
        );

        settlementsCreated++;
        subOrdersSettled += itemDrafts.length;
        totalGrossPaise += sellerGrossPaise;
        totalCommissionPaise += sellerCommissionPaise;
        totalNetPayablePaise += sellerNetPayablePaise;
        settlementIds.push(settlement.id);
      }

      return {
        settlementsCreated,
        subOrdersSettled,
        totalGrossPaise,
        totalCommissionPaise,
        totalNetPayablePaise,
        settlementIds,
      };
    });
  }
}
