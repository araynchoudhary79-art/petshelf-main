import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import type {
  AdminAnalyticsDto,
  AdminAuditLogDto,
  AdminAuditLogsQuery,
  AdminFraudAlertDto,
  AdminOrderItemDto,
  AdminOrdersQuery,
  AdminOverviewDto,
} from "./dto/admin.openapi.dto.js";

function toBigInt(value: bigint | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  return typeof value === "bigint" ? value : BigInt(value);
}

interface GmvRow {
  gmv_paise: bigint | string;
}

interface CommissionRow {
  commission_paise: bigint | string;
}

interface CitySalesRow {
  city_id: string;
  city_name: string;
  order_count: bigint | string;
  gmv_paise: bigint | string;
}

interface TopCategoryRow {
  category_id: string;
  category_name: string;
  item_count: bigint | string;
  gmv_paise: bigint | string;
}

interface SellerRiskRow {
  seller_id: string;
  business_name: string;
  total_sub_orders: bigint | string;
  bad_sub_orders: bigint | string;
  latest_at: Date;
}

interface VelocityRow {
  user_id: string;
  order_count: bigint | string;
  latest_at: Date;
}

@Injectable()
export class AdminOpsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(): Promise<AdminOverviewDto> {
    const [
      totalUsers,
      activeSellers,
      pendingKycSellers,
      pendingModerationProducts,
      totalOrders,
      pendingReturns,
      gmvRows,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.seller.count({ where: { kycStatus: "APPROVED", isActive: true } }),
      this.prisma.seller.count({ where: { kycStatus: { in: ["PENDING", "UNDER_REVIEW"] } } }),
      this.prisma.product.count({ where: { status: "PENDING_APPROVAL" } }),
      this.prisma.order.count(),
      this.prisma.subOrder.count({ where: { status: "RETURN_REQUESTED" } }),
      this.prisma.$queryRaw<GmvRow[]>`
        SELECT COALESCE(SUM(o.total_paise), 0)::bigint AS gmv_paise
        FROM orders o
        WHERE EXISTS (
          SELECT 1 FROM payments p
          WHERE p.order_id = o.id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
        )
      `,
    ]);

    return {
      totalUsers,
      activeSellers,
      pendingKycSellers,
      pendingModerationProducts,
      totalOrders,
      pendingReturns,
      totalGmvPaise: toBigInt(gmvRows[0]?.gmv_paise).toString(),
    };
  }

  async getAnalytics(): Promise<AdminAnalyticsDto> {
    const [
      gmvRows,
      commissionRows,
      totalOrders,
      activeSellers,
      sellersKyc,
      productsModeration,
      orderStatusGroups,
      cityRows,
      topCategoryRows,
      totalSubOrders,
      returnSubOrders,
    ] = await Promise.all([
      this.prisma.$queryRaw<GmvRow[]>`
        SELECT COALESCE(SUM(o.total_paise), 0)::bigint AS gmv_paise
        FROM orders o
        WHERE EXISTS (
          SELECT 1 FROM payments p
          WHERE p.order_id = o.id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
        )
      `,
      this.prisma.$queryRaw<CommissionRow[]>`
        SELECT COALESCE(SUM(so.commission_paise), 0)::bigint AS commission_paise
        FROM sub_orders so
        WHERE so.status NOT IN ('PENDING_PAYMENT', 'CANCELLED', 'REFUNDED')
          AND EXISTS (
            SELECT 1 FROM payments p
            WHERE p.order_id = so.order_id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
          )
      `,
      this.prisma.order.count(),
      this.prisma.seller.count({ where: { kycStatus: "APPROVED", isActive: true } }),
      this.prisma.seller.count({ where: { kycStatus: { in: ["PENDING", "UNDER_REVIEW"] } } }),
      this.prisma.product.count({ where: { status: "PENDING_APPROVAL" } }),
      this.prisma.order.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<CitySalesRow[]>`
        SELECT
          c.id::text AS city_id,
          c.name AS city_name,
          COUNT(o.id)::bigint AS order_count,
          COALESCE(SUM(o.total_paise), 0)::bigint AS gmv_paise
        FROM orders o
        INNER JOIN cities c ON c.id = o.city_id
        WHERE EXISTS (
          SELECT 1 FROM payments p
          WHERE p.order_id = o.id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
        )
        GROUP BY c.id, c.name
        ORDER BY gmv_paise DESC
      `,
      this.prisma.$queryRaw<TopCategoryRow[]>`
        SELECT
          cat.id::text AS category_id,
          cat.name AS category_name,
          COALESCE(SUM(oi.quantity), 0)::bigint AS item_count,
          COALESCE(SUM(oi.line_total_paise), 0)::bigint AS gmv_paise
        FROM order_items oi
        INNER JOIN sub_orders so ON so.id = oi.sub_order_id
        INNER JOIN product_variants pv ON pv.id = oi.variant_id
        INNER JOIN products pr ON pr.id = pv.product_id
        INNER JOIN categories cat ON cat.id = pr.category_id
        WHERE so.status NOT IN ('PENDING_PAYMENT', 'CANCELLED', 'REFUNDED')
          AND EXISTS (
            SELECT 1 FROM payments p
            WHERE p.order_id = so.order_id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
          )
        GROUP BY cat.id, cat.name
        ORDER BY gmv_paise DESC
        LIMIT 10
      `,
      this.prisma.subOrder.count(),
      this.prisma.subOrder.count({
        where: { status: { in: ["RETURN_REQUESTED", "RETURNED", "REFUNDED"] } },
      }),
    ]);

    const ordersByStatus: Record<string, number> = {};
    for (const group of orderStatusGroups) {
      ordersByStatus[group.status] = group._count._all;
    }

    const returnRateBps =
      totalSubOrders === 0
        ? 0
        : Number((BigInt(returnSubOrders) * 10000n) / BigInt(totalSubOrders));

    return {
      gmvPaise: toBigInt(gmvRows[0]?.gmv_paise).toString(),
      commissionPaise: toBigInt(commissionRows[0]?.commission_paise).toString(),
      totalOrders,
      activeSellers,
      ordersByStatus,
      pendingApprovals: {
        sellersKyc,
        productsModeration,
        total: sellersKyc + productsModeration,
      },
      citySales: cityRows.map((row) => ({
        cityId: row.city_id,
        cityName: row.city_name,
        orderCount: Number(toBigInt(row.order_count)),
        gmvPaise: toBigInt(row.gmv_paise).toString(),
      })),
      topCategories: topCategoryRows.map((row) => ({
        categoryId: row.category_id,
        categoryName: row.category_name,
        itemCount: Number(toBigInt(row.item_count)),
        gmvPaise: toBigInt(row.gmv_paise).toString(),
      })),
      returnRateBps,
    };
  }

  async listOrders(
    query: AdminOrdersQuery,
  ): Promise<{ data: AdminOrderItemDto[]; meta: PaginationMetaDto }> {
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.sellerId ? { subOrders: { some: { sellerId: query.sellerId } } } : {}),
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: "insensitive" } },
              {
                subOrders: {
                  some: { subOrderNumber: { contains: query.search, mode: "insensitive" } },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          city: { select: { name: true } },
          subOrders: {
            orderBy: { createdAt: "asc" },
            include: {
              seller: { select: { businessName: true } },
            },
          },
        },
      }),
    ]);

    return {
      data: rows.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        userId: order.userId,
        cityId: order.cityId,
        cityName: order.city.name,
        status: order.status,
        subtotalPaise: order.subtotalPaise.toString(),
        deliveryFeePaise: order.deliveryFeePaise.toString(),
        discountPaise: order.discountPaise.toString(),
        totalPaise: order.totalPaise.toString(),
        subOrders: order.subOrders.map((so) => ({
          id: so.id,
          subOrderNumber: so.subOrderNumber,
          sellerId: so.sellerId,
          sellerName: so.seller.businessName,
          status: so.status,
          subtotalPaise: so.subtotalPaise.toString(),
          deliveryFeePaise: so.deliveryFeePaise.toString(),
          commissionPaise: so.commissionPaise.toString(),
          sellerNetPaise: so.sellerNetPaise.toString(),
        })),
        createdAt: order.createdAt.toISOString(),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async listAuditLogs(
    query: AdminAuditLogsQuery,
  ): Promise<{ data: AdminAuditLogDto[]; meta: PaginationMetaDto }> {
    const page = query.page;
    const limit = query.limit;
    const createdAtFilter: Prisma.DateTimeFilter = {
      ...(query.from ? { gte: new Date(query.from) } : {}),
      ...(query.to ? { lte: new Date(query.to) } : {}),
    };

    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.actorRole ? { actorRole: query.actorRole } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.from || query.to ? { createdAt: createdAtFilter } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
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
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getFraudAlerts(now: Date = new Date()): Promise<AdminFraudAlertDto[]> {
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const [sellerRisks, riskyUsers, velocityRows, webhookErrors] = await Promise.all([
      this.prisma.$queryRaw<SellerRiskRow[]>`
        SELECT
          so.seller_id::text AS seller_id,
          s.business_name,
          COUNT(*)::bigint AS total_sub_orders,
          SUM(CASE WHEN so.status IN ('CANCELLED', 'RETURNED', 'REFUNDED') THEN 1 ELSE 0 END)::bigint AS bad_sub_orders,
          MAX(so.updated_at) AS latest_at
        FROM sub_orders so
        INNER JOIN sellers s ON s.id = so.seller_id
        GROUP BY so.seller_id, s.business_name
        HAVING COUNT(*) >= 2
          AND (SUM(CASE WHEN so.status IN ('CANCELLED', 'RETURNED', 'REFUNDED') THEN 1 ELSE 0 END) * 100) / COUNT(*) >= 40
        ORDER BY latest_at DESC
        LIMIT 25
      `,
      this.prisma.user.findMany({
        where: {
          OR: [{ failedLoginAttempts: { gte: 3 } }, { lockedUntil: { gt: now } }],
        },
        select: {
          id: true,
          failedLoginAttempts: true,
          lockedUntil: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 25,
      }),
      this.prisma.$queryRaw<VelocityRow[]>`
        SELECT
          user_id::text AS user_id,
          COUNT(*)::bigint AS order_count,
          MAX(created_at) AS latest_at
        FROM orders
        WHERE created_at >= ${oneHourAgo}
        GROUP BY user_id
        HAVING COUNT(*) >= 5
        ORDER BY order_count DESC
        LIMIT 25
      `,
      this.prisma.webhookEvent.findMany({
        where: { processingError: { not: null } },
        select: {
          id: true,
          externalEventId: true,
          eventType: true,
          processingError: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    const alerts: AdminFraudAlertDto[] = [];

    for (const row of sellerRisks) {
      const total = toBigInt(row.total_sub_orders);
      const bad = toBigInt(row.bad_sub_orders);
      const ratePct = total === 0n ? 0n : (bad * 100n) / total;
      alerts.push({
        id: `HIGH_SELLER_CANCEL_REFUND_RATE:${row.seller_id}`,
        severity: ratePct >= 60n ? "HIGH" : "MEDIUM",
        ruleCode: "HIGH_SELLER_CANCEL_REFUND_RATE",
        entityType: "SELLER",
        entityId: row.seller_id,
        summary: `Seller "${row.business_name}" cancel/refund rate is ${ratePct.toString()}% (${bad.toString()}/${total.toString()} sub-orders)`,
        createdAt: new Date(row.latest_at).toISOString(),
      });
    }

    for (const user of riskyUsers) {
      const isLocked = user.lockedUntil !== null && user.lockedUntil > now;
      alerts.push({
        id: `ACCOUNT_LOCKOUT_RISK:${user.id}`,
        severity: isLocked || user.failedLoginAttempts >= 5 ? "HIGH" : "MEDIUM",
        ruleCode: "ACCOUNT_LOCKOUT_RISK",
        entityType: "USER",
        entityId: user.id,
        summary: isLocked
          ? `Account currently locked until ${user.lockedUntil!.toISOString()} (${user.failedLoginAttempts} failed logins)`
          : `Account has ${user.failedLoginAttempts} failed login attempts`,
        createdAt: user.updatedAt.toISOString(),
      });
    }

    for (const row of velocityRows) {
      const count = Number(toBigInt(row.order_count));
      alerts.push({
        id: `ORDER_VELOCITY_SPIKE:${row.user_id}`,
        severity: count >= 10 ? "HIGH" : "MEDIUM",
        ruleCode: "ORDER_VELOCITY_SPIKE",
        entityType: "USER",
        entityId: row.user_id,
        summary: `User placed ${count} orders within the last hour`,
        createdAt: new Date(row.latest_at).toISOString(),
      });
    }

    for (const evt of webhookErrors) {
      alerts.push({
        id: `WEBHOOK_PROCESSING_ERROR:${evt.id}`,
        severity: "HIGH",
        ruleCode: "WEBHOOK_PROCESSING_ERROR",
        entityType: "WEBHOOK_EVENT",
        entityId: evt.id,
        summary: `Webhook ${evt.eventType} (${evt.externalEventId}) failed: ${evt.processingError ?? "unknown error"}`,
        createdAt: evt.createdAt.toISOString(),
      });
    }

    return alerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
