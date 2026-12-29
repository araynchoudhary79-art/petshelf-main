import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";

export const ADMIN_ANALYTICS_CACHE_TTL_SECONDS = 60;

export const AdminAnalyticsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  cityId: z.string().uuid().optional(),
});
export type AdminAnalyticsQuery = z.infer<typeof AdminAnalyticsQuerySchema>;

export interface CitySalesMetric {
  cityId: string;
  cityName: string;
  ordersCount: number;
  gmvPaise: number;
  commissionPaise: number;
}

export interface TopCategoryMetric {
  categoryId: string;
  categoryName: string;
  species: string;
  unitsSold: number;
  gmvPaise: number;
}

export interface AdminDetailedAnalyticsResponse {
  totalGmvPaise: number;
  totalCommissionPaise: number;
  totalOrders: number;
  totalSubOrders: number;
  deliveredSubOrders: number;
  cancelledSubOrders: number;
  returnedOrRefundedSubOrders: number;
  returnRateBps: number;
  activeSellersCount: number;
  pendingKycCount: number;
  pendingProductModerationCount: number;
  cityWiseSales: CitySalesMetric[];
  topCategories: TopCategoryMetric[];
}

@Injectable()
export class AdminAnalyticsService {
  private readonly logger = new Logger(AdminAnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getAnalytics(query: AdminAnalyticsQuery = {}): Promise<AdminDetailedAnalyticsResponse> {
    const parsed = AdminAnalyticsQuerySchema.parse(query);
    const cacheKey = `admin:analytics:${parsed.cityId ?? "ALL"}:${parsed.from ?? "ALL"}:${parsed.to ?? "ALL"}`;

    const cached = await this.readCache(cacheKey);
    if (cached !== null) return cached;
    const createdAtFilter: Prisma.DateTimeFilter | undefined =
      parsed.from || parsed.to
        ? {
            ...(parsed.from ? { gte: new Date(parsed.from) } : {}),
            ...(parsed.to ? { lte: new Date(parsed.to) } : {}),
          }
        : undefined;

    const orderWhere: Prisma.OrderWhereInput = {
      ...(parsed.cityId ? { cityId: parsed.cityId } : {}),
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    };

    const subOrderWhere: Prisma.SubOrderWhereInput = {
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
      ...(parsed.cityId ? { order: { cityId: parsed.cityId } } : {}),
    };

    const [
      totalOrders,
      activeSellersCount,
      pendingKycCount,
      pendingProductModerationCount,
      subOrders,
    ] = await Promise.all([
      this.prisma.order.count({ where: orderWhere }),
      this.prisma.seller.count({ where: { kycStatus: "APPROVED", isActive: true } }),
      this.prisma.seller.count({ where: { kycStatus: { in: ["PENDING", "UNDER_REVIEW"] } } }),
      this.prisma.product.count({ where: { status: "PENDING_APPROVAL" } }),
      this.prisma.subOrder.findMany({
        where: subOrderWhere,
        select: {
          id: true,
          orderId: true,
          status: true,
          subtotalPaise: true,
          commissionPaise: true,
          order: {
            select: {
              cityId: true,
              city: { select: { name: true } },
            },
          },
          items: {
            select: {
              quantity: true,
              lineTotalPaise: true,
              variant: {
                select: {
                  product: {
                    select: {
                      categoryId: true,
                      category: { select: { name: true, species: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    let totalGmv = 0n;
    let totalCommission = 0n;
    let deliveredSubOrders = 0;
    let cancelledSubOrders = 0;
    let returnedOrRefundedSubOrders = 0;

    const cityMap = new Map<
      string,
      { cityName: string; orderIds: Set<string>; gmv: bigint; commission: bigint }
    >();
    const categoryMap = new Map<
      string,
      { categoryName: string; species: string; unitsSold: number; gmv: bigint }
    >();

    for (const so of subOrders) {
      if (so.status === "DELIVERED") deliveredSubOrders++;
      if (so.status === "CANCELLED") cancelledSubOrders++;
      if (
        so.status === "RETURN_REQUESTED" ||
        so.status === "RETURNED" ||
        so.status === "REFUNDED"
      ) {
        returnedOrRefundedSubOrders++;
      }

      const isRecognizedGmv = so.status !== "PENDING_PAYMENT" && so.status !== "CANCELLED";
      if (!isRecognizedGmv) continue;

      totalGmv += so.subtotalPaise;
      totalCommission += so.commissionPaise;

      const cityId = so.order.cityId;
      const existingCity = cityMap.get(cityId) ?? {
        cityName: so.order.city.name,
        orderIds: new Set<string>(),
        gmv: 0n,
        commission: 0n,
      };
      existingCity.orderIds.add(so.orderId);
      existingCity.gmv += so.subtotalPaise;
      existingCity.commission += so.commissionPaise;
      cityMap.set(cityId, existingCity);

      for (const item of so.items) {
        const category = item.variant.product.category;
        const catId = item.variant.product.categoryId;
        const existingCat = categoryMap.get(catId) ?? {
          categoryName: category.name,
          species: category.species,
          unitsSold: 0,
          gmv: 0n,
        };
        existingCat.unitsSold += item.quantity;
        existingCat.gmv += item.lineTotalPaise;
        categoryMap.set(catId, existingCat);
      }
    }

    const totalSubOrders = subOrders.length;
    const returnRateBps =
      totalSubOrders === 0
        ? 0
        : Number((BigInt(returnedOrRefundedSubOrders) * 10000n) / BigInt(totalSubOrders));

    const cityWiseSales: CitySalesMetric[] = Array.from(cityMap.entries())
      .map(([cityId, data]) => ({
        cityId,
        cityName: data.cityName,
        ordersCount: data.orderIds.size,
        gmvPaise: Number(data.gmv),
        commissionPaise: Number(data.commission),
      }))
      .sort((a, b) => b.gmvPaise - a.gmvPaise);

    const topCategories: TopCategoryMetric[] = Array.from(categoryMap.entries())
      .map(([categoryId, data]) => ({
        categoryId,
        categoryName: data.categoryName,
        species: data.species,
        unitsSold: data.unitsSold,
        gmvPaise: Number(data.gmv),
      }))
      .sort((a, b) => b.gmvPaise - a.gmvPaise);

    const response: AdminDetailedAnalyticsResponse = {
      totalGmvPaise: Number(totalGmv),
      totalCommissionPaise: Number(totalCommission),
      totalOrders,
      totalSubOrders,
      deliveredSubOrders,
      cancelledSubOrders,
      returnedOrRefundedSubOrders,
      returnRateBps,
      activeSellersCount,
      pendingKycCount,
      pendingProductModerationCount,
      cityWiseSales,
      topCategories,
    };

    await this.writeCache(cacheKey, response);
    return response;
  }

  private async readCache(key: string): Promise<AdminDetailedAnalyticsResponse | null> {
    try {
      const raw = await this.redis.getClient().get(key);
      if (!raw) return null;
      return JSON.parse(raw) as AdminDetailedAnalyticsResponse;
    } catch (err: unknown) {
      this.logger.warn(
        { key, err: err instanceof Error ? err.message : String(err) },
        "Redis cache read failed for admin analytics; falling back to PostgreSQL",
      );
      return null;
    }
  }

  private async writeCache(key: string, value: AdminDetailedAnalyticsResponse): Promise<void> {
    try {
      await this.redis
        .getClient()
        .set(key, JSON.stringify(value), "EX", ADMIN_ANALYTICS_CACHE_TTL_SECONDS);
    } catch (err: unknown) {
      this.logger.warn(
        { key, err: err instanceof Error ? err.message : String(err) },
        "Redis cache write failed for admin analytics; continuing fail-open",
      );
    }
  }
}
