import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import type { AdminAuditLogDto } from "./dto/admin.openapi.dto.js";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export const AdminAuditLogFilterSchema = z.object({
  actorId: z.string().uuid().optional(),
  actorRole: z.string().trim().min(1).max(32).optional(),
  action: z.string().trim().min(1).max(100).optional(),
  entityType: z.string().trim().min(1).max(64).optional(),
  entityId: z.string().trim().min(1).max(100).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminAuditLogFilter = z.infer<typeof AdminAuditLogFilterSchema>;

export const AdminFraudAlertsQuerySchema = z.object({
  windowDays: z.coerce.number().int().min(1).max(90).default(30),
});
export type AdminFraudAlertsQuery = z.infer<typeof AdminFraudAlertsQuerySchema>;

export interface FraudRiskAlert {
  severity: "HIGH" | "MEDIUM";
  type: "HIGH_REFUND_SELLER" | "HIGH_CANCELLATION_SELLER" | "ABNORMAL_ORDER_BURST";
  entityType: "SELLER" | "USER";
  entityId: string;
  title: string;
  description: string;
  metrics: Record<string, number>;
  detectedAt: string;
}

@Injectable()
export class AdminAuditFraudService {
  constructor(private readonly prisma: PrismaService) {}

  async listAuditLogs(
    query: AdminAuditLogFilter,
  ): Promise<{ data: AdminAuditLogDto[]; meta: PaginationMetaDto }> {
    const parsed = AdminAuditLogFilterSchema.parse(query);
    const createdAtFilter: Prisma.DateTimeFilter = {
      ...(parsed.from ? { gte: new Date(parsed.from) } : {}),
      ...(parsed.to ? { lte: new Date(parsed.to) } : {}),
    };

    const where: Prisma.AuditLogWhereInput = {
      ...(parsed.actorId ? { actorId: parsed.actorId } : {}),
      ...(parsed.actorRole ? { actorRole: parsed.actorRole } : {}),
      ...(parsed.action ? { action: parsed.action } : {}),
      ...(parsed.entityType ? { entityType: parsed.entityType } : {}),
      ...(parsed.entityId ? { entityId: parsed.entityId } : {}),
      ...(parsed.from || parsed.to ? { createdAt: createdAtFilter } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        skip: (parsed.page - 1) * parsed.limit,
        take: parsed.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        action: row.action,
        actorId: row.actorId,
        actorRole: row.actorRole,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: (typeof row.metadata === "object" && row.metadata !== null
          ? row.metadata
          : {}) as Record<string, unknown>,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page: parsed.page,
        limit: parsed.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / parsed.limit),
      },
    };
  }

  async getFraudAlerts(
    query: AdminFraudAlertsQuery = { windowDays: 30 },
    now: Date = new Date(),
  ): Promise<FraudRiskAlert[]> {
    const { windowDays } = AdminFraudAlertsQuerySchema.parse(query);
    const windowStart = new Date(now.getTime() - windowDays * MS_PER_DAY);
    const detectedAt = now.toISOString();

    const [subOrders, recentOrders] = await Promise.all([
      this.prisma.subOrder.findMany({
        where: {
          createdAt: { gte: windowStart },
          seller: { kycStatus: "APPROVED", isActive: true },
        },
        select: {
          sellerId: true,
          status: true,
          seller: { select: { businessName: true } },
        },
      }),
      this.prisma.order.findMany({
        where: { createdAt: { gte: windowStart } },
        select: { userId: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const sellerStats = new Map<
      string,
      { businessName: string; total: number; refundOrReturn: number; cancelled: number }
    >();
    for (const so of subOrders) {
      const stats = sellerStats.get(so.sellerId) ?? {
        businessName: so.seller.businessName,
        total: 0,
        refundOrReturn: 0,
        cancelled: 0,
      };
      stats.total++;
      if (so.status === "RETURN_REQUESTED" || so.status === "REFUNDED") {
        stats.refundOrReturn++;
      }
      if (so.status === "CANCELLED") {
        stats.cancelled++;
      }
      sellerStats.set(so.sellerId, stats);
    }

    const alerts: FraudRiskAlert[] = [];

    for (const [sellerId, stats] of sellerStats.entries()) {
      if (stats.total < 3) continue;

      const refundRateBps = Math.floor((stats.refundOrReturn * 10000) / stats.total);
      if (refundRateBps > 1500) {
        alerts.push({
          severity: refundRateBps >= 3000 ? "HIGH" : "MEDIUM",
          type: "HIGH_REFUND_SELLER",
          entityType: "SELLER",
          entityId: sellerId,
          title: `High refund/return rate for ${stats.businessName}`,
          description: `Seller had ${stats.refundOrReturn}/${stats.total} return/refunded sub-orders (${(refundRateBps / 100).toFixed(2)}%) in the last ${windowDays} days.`,
          metrics: {
            totalSubOrders: stats.total,
            refundOrReturnCount: stats.refundOrReturn,
            refundRateBps,
          },
          detectedAt,
        });
      }

      const cancelRateBps = Math.floor((stats.cancelled * 10000) / stats.total);
      if (cancelRateBps > 2000) {
        alerts.push({
          severity: cancelRateBps >= 4000 ? "HIGH" : "MEDIUM",
          type: "HIGH_CANCELLATION_SELLER",
          entityType: "SELLER",
          entityId: sellerId,
          title: `High cancellation rate for ${stats.businessName}`,
          description: `Seller had ${stats.cancelled}/${stats.total} cancelled sub-orders (${(cancelRateBps / 100).toFixed(2)}%) in the last ${windowDays} days.`,
          metrics: { totalSubOrders: stats.total, cancelledCount: stats.cancelled, cancelRateBps },
          detectedAt,
        });
      }
    }

    const ordersByUser = new Map<string, number[]>();
    for (const order of recentOrders) {
      const timestamps = ordersByUser.get(order.userId) ?? [];
      timestamps.push(order.createdAt.getTime());
      ordersByUser.set(order.userId, timestamps);
    }

    for (const [userId, timestamps] of ordersByUser.entries()) {
      const maxIn1h = maxOrdersInWindow(timestamps, MS_PER_HOUR);
      const maxIn24h = maxOrdersInWindow(timestamps, MS_PER_DAY);
      if (maxIn1h >= 5 || maxIn24h >= 10) {
        alerts.push({
          severity: maxIn1h >= 8 || maxIn24h >= 15 ? "HIGH" : "MEDIUM",
          type: "ABNORMAL_ORDER_BURST",
          entityType: "USER",
          entityId: userId,
          title: `Abnormal order burst detected for customer`,
          description: `Customer placed up to ${maxIn1h} orders in 1 hour and ${maxIn24h} orders in 24 hours within the last ${windowDays} days.`,
          metrics: { maxOrdersIn1h: maxIn1h, maxOrdersIn24h: maxIn24h },
          detectedAt,
        });
      }
    }

    return alerts;
  }
}

function maxOrdersInWindow(sortedTimestamps: number[], windowMs: number): number {
  let left = 0;
  let maxCount = 0;
  for (let right = 0; right < sortedTimestamps.length; right++) {
    while (sortedTimestamps[right]! - sortedTimestamps[left]! > windowMs) {
      left++;
    }
    const count = right - left + 1;
    if (count > maxCount) maxCount = count;
  }
  return maxCount;
}
