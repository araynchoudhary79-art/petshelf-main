import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { computeSubOrderLedgerAllocation } from "../ledger/ledger.service.js";
import type { SellerEarningsQuery } from "./dto/seller-portal.openapi.dto.js";

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = CSV_FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export interface SellerEarningsSummaryResponse {
  totals: {
    grossSalesPaise: number;
    totalCommissionPaise: number;
    netEarningsPaise: number;
    refundedPaise: number;
    pendingSettlementPaise: number;
    settledPaise: number;
  };
  data: Array<{
    subOrderId: string;
    subOrderNumber: string;
    status: string;
    subtotalPaise: number;
    commissionPaise: number;
    sellerNetPaise: number;
    createdAt: string;
    deliveredAt: string | null;
  }>;
  settlements: Array<{
    id: string;
    grossPaise: number;
    commissionPaise: number;
    netPayablePaise: number;
    status: string;
    periodStart: string;
    periodEnd: string;
  }>;
  meta: PaginationMetaDto;
}

@Injectable()
export class SellerEarningsService {
  constructor(private readonly prisma: PrismaService) {}

  async getEarnings(
    userId: string,
    query: SellerEarningsQuery,
  ): Promise<SellerEarningsSummaryResponse> {
    const seller = await this.requireApprovedSeller(userId);
    const createdAtFilter = this.buildDateRange(query.from, query.to);
    const where: Prisma.SubOrderWhereInput = {
      sellerId: seller.id,
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    };

    const [allRows, total, pageRows, settlements] = await Promise.all([
      this.prisma.subOrder.findMany({
        where,
        select: {
          status: true,
          subtotalPaise: true,
          deliveryFeePaise: true,
          commissionBps: true,
        },
      }),
      this.prisma.subOrder.count({ where }),
      this.prisma.subOrder.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          subOrderNumber: true,
          status: true,
          subtotalPaise: true,
          commissionPaise: true,
          sellerNetPaise: true,
          createdAt: true,
          deliveredAt: true,
        },
      }),
      this.prisma.settlement.findMany({
        where: { sellerId: seller.id },
        orderBy: { periodEnd: "desc" },
        take: 20,
      }),
    ]);

    let grossSales = 0n;
    let totalCommission = 0n;
    let netEarnings = 0n;
    let refunded = 0n;

    for (const row of allRows) {
      if (row.status === "CANCELLED") continue;
      // Matches SettlementsService / LedgerService exactly:
      // commission on subtotalPaise; seller payable = (subtotal - commission) + deliveryFeePaise
      const allocation = computeSubOrderLedgerAllocation(
        row.subtotalPaise,
        row.deliveryFeePaise,
        row.commissionBps,
      );
      if (row.status === "REFUNDED") {
        refunded += allocation.subOrderTotalPaise;
        continue;
      }
      grossSales += allocation.subOrderTotalPaise;
      totalCommission += allocation.commissionPaise;
      netEarnings += allocation.sellerPayablePaise;
    }

    let settled = 0n;
    let pendingSettlement = 0n;
    for (const st of settlements) {
      if (st.status === "PAID") settled += st.netPayablePaise;
      else pendingSettlement += st.netPayablePaise;
    }

    return {
      totals: {
        grossSalesPaise: Number(grossSales),
        totalCommissionPaise: Number(totalCommission),
        netEarningsPaise: Number(netEarnings),
        refundedPaise: Number(refunded),
        pendingSettlementPaise: Number(pendingSettlement),
        settledPaise: Number(settled),
      },
      data: pageRows.map((row) => ({
        subOrderId: row.id,
        subOrderNumber: row.subOrderNumber,
        status: row.status,
        subtotalPaise: Number(row.subtotalPaise),
        commissionPaise: Number(row.commissionPaise),
        sellerNetPaise: Number(row.sellerNetPaise),
        createdAt: row.createdAt.toISOString(),
        deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      })),
      settlements: settlements.map((st) => ({
        id: st.id,
        grossPaise: Number(st.grossPaise),
        commissionPaise: Number(st.commissionPaise),
        netPayablePaise: Number(st.netPayablePaise),
        status: st.status,
        periodStart: st.periodStart.toISOString(),
        periodEnd: st.periodEnd.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async exportPayoutsCsv(
    userId: string,
    query: { from?: string | undefined; to?: string | undefined },
  ): Promise<{ filename: string; csv: string }> {
    const seller = await this.requireApprovedSeller(userId);
    const createdAtFilter = this.buildDateRange(query.from, query.to);
    const rows = await this.prisma.subOrder.findMany({
      where: {
        sellerId: seller.id,
        ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        subOrderNumber: true,
        createdAt: true,
        status: true,
        subtotalPaise: true,
        commissionPaise: true,
        sellerNetPaise: true,
        deliveredAt: true,
      },
    });

    const header = [
      "SubOrderNumber",
      "OrderDate",
      "Status",
      "GrossAmountINR",
      "GrossAmountPaise",
      "CommissionPaise",
      "SellerNetPaise",
      "DeliveredAt",
    ].join(",");

    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.subOrderNumber),
        escapeCsvCell(r.createdAt.toISOString()),
        escapeCsvCell(r.status),
        escapeCsvCell((Number(r.subtotalPaise) / 100).toFixed(2)),
        escapeCsvCell(r.subtotalPaise.toString()),
        escapeCsvCell(r.commissionPaise.toString()),
        escapeCsvCell(r.sellerNetPaise.toString()),
        escapeCsvCell(r.deliveredAt ? r.deliveredAt.toISOString() : ""),
      ].join(","),
    );

    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      filename: `petshelf-payouts-${dateStamp}.csv`,
      csv: [header, ...lines].join("\r\n"),
    };
  }

  private buildDateRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
    if (!from && !to) return undefined;
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  private async requireApprovedSeller(userId: string): Promise<{ id: string }> {
    const seller = await this.prisma.seller.findUnique({
      where: { userId },
      select: { id: true, kycStatus: true, isActive: true },
    });
    if (!seller) throw new NotFoundException("Seller profile not found");
    if (seller.kycStatus !== "APPROVED" || !seller.isActive) {
      throw new ForbiddenException("Approved active seller account required");
    }
    return { id: seller.id };
  }
}
