import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import {
  assertValidSellerTransition,
  getAllowedNextStatuses,
} from "../orders/sub-order-state-machine.js";
import { PaymentsService } from "../payments/payments.service.js";
import type {
  SellerSubOrderDetailDto,
  SellerSubOrderSummaryDto,
  SellerSubOrdersQuery,
  SellerUpdateSubOrderStatusInput,
} from "./dto/seller-portal.openapi.dto.js";

function readAddressSnapshot(snapshot: unknown): {
  recipientName: string | null;
  destinationCity: string | null;
  destinationPincode: string | null;
} {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    return { recipientName: null, destinationCity: null, destinationPincode: null };
  }
  const r = snapshot as Record<string, unknown>;
  return {
    recipientName: typeof r.recipientName === "string" ? r.recipientName : null,
    destinationCity:
      typeof r.cityName === "string" ? r.cityName : typeof r.city === "string" ? r.city : null,
    destinationPincode: typeof r.pincode === "string" ? r.pincode : null,
  };
}

@Injectable()
export class SellerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly queueProducer: QueueProducerService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async listSubOrders(
    userId: string,
    query: SellerSubOrdersQuery,
  ): Promise<{ data: SellerSubOrderSummaryDto[]; meta: PaginationMetaDto }> {
    const seller = await this.requireApprovedSeller(userId);
    const where: Prisma.SubOrderWhereInput = {
      sellerId: seller.id,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { subOrderNumber: { contains: query.q, mode: "insensitive" } },
              { order: { orderNumber: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const total = await this.prisma.subOrder.count({ where });
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    if (total === 0 || (query.page - 1) * query.limit >= total) {
      return { data: [], meta: { page: query.page, limit: query.limit, total, totalPages } };
    }

    const rows = await this.prisma.subOrder.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        order: { select: { orderNumber: true, addressSnapshot: true } },
        items: { select: { quantity: true } },
      },
    });

    return {
      data: rows.map((row) => {
        const addr = readAddressSnapshot(row.order.addressSnapshot);
        return {
          id: row.id,
          subOrderNumber: row.subOrderNumber,
          orderNumber: row.order.orderNumber,
          status: row.status,
          itemCount: row.items.reduce((sum, i) => sum + i.quantity, 0),
          subtotalPaise: Number(row.subtotalPaise),
          commissionPaise: Number(row.commissionPaise),
          sellerNetPaise: Number(row.sellerNetPaise),
          destinationCity: addr.destinationCity,
          destinationPincode: addr.destinationPincode,
          courierName: row.courierName,
          trackingNumber: row.trackingNumber,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      meta: { page: query.page, limit: query.limit, total, totalPages },
    };
  }

  async getSubOrder(userId: string, subOrderId: string): Promise<SellerSubOrderDetailDto> {
    const seller = await this.requireApprovedSeller(userId);
    const row = await this.prisma.subOrder.findUnique({
      where: { id: subOrderId },
      include: {
        order: { select: { orderNumber: true, addressSnapshot: true } },
        items: true,
      },
    });
    if (!row) throw new NotFoundException("Sub-order not found");
    if (row.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot view a sub-order belonging to another seller");
    }

    return this.toDetailDto(row);
  }

  async updateSubOrderStatus(
    userId: string,
    actorRole: string,
    subOrderId: string,
    input: SellerUpdateSubOrderStatusInput,
    ipAddress: string | null = null,
  ): Promise<SellerSubOrderDetailDto> {
    const seller = await this.requireApprovedSeller(userId);
    const resolvedRole: "ADMIN" | "SELLER" = actorRole === "ADMIN" ? "ADMIN" : "SELLER";

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sub_orders WHERE id = ${subOrderId}::uuid FOR UPDATE
      `;
      const existing = await tx.subOrder.findUnique({
        where: { id: subOrderId },
        include: {
          order: {
            select: {
              orderNumber: true,
              addressSnapshot: true,
              user: { select: { email: true } },
              payments: { orderBy: { createdAt: "desc" }, take: 1 },
            },
          },
          items: true,
        },
      });
      if (!existing) throw new NotFoundException("Sub-order not found");
      if (existing.sellerId !== seller.id) {
        throw new ForbiddenException("Cannot modify a sub-order belonging to another seller");
      }

      assertValidSellerTransition(existing.status, input.status, {
        courierName: input.courierName,
        trackingNumber: input.trackingNumber,
        batchExpiryNotes: input.batchExpiryNotes,
        cancellationReason: input.cancellationReason,
      });

      const latestPaymentStatus = existing.order.payments?.[0]?.status;
      const isPrepaidCancel =
        input.status === "CANCELLED" &&
        (latestPaymentStatus === "CAPTURED" || latestPaymentStatus === "PARTIALLY_REFUNDED");
      if (isPrepaidCancel) {
        return {
          mode: "prepaid_cancel" as const,
          reason: input.cancellationReason!.trim(),
          subOrderNumber: existing.subOrderNumber,
          orderNumber: existing.order.orderNumber,
          buyerEmail: existing.order.user?.email ?? null,
        };
      }

      const saved = await tx.subOrder.update({
        where: { id: subOrderId },
        data: {
          status: input.status,
          ...(input.status === "SHIPPED"
            ? {
                courierName: input.courierName!.trim(),
                trackingNumber: input.trackingNumber!.trim(),
              }
            : {}),
          ...(input.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
          ...(input.status === "CANCELLED"
            ? { cancelledReason: input.cancellationReason!.trim() }
            : {}),
        },
        include: {
          order: { select: { orderNumber: true, addressSnapshot: true } },
          items: true,
        },
      });

      if (input.status === "CANCELLED") {
        const restoreMap = new Map<string, number>();
        for (const item of existing.items) {
          restoreMap.set(item.variantId, (restoreMap.get(item.variantId) ?? 0) + item.quantity);
        }
        const sortedVariantIds = [...restoreMap.keys()].sort((a, b) => a.localeCompare(b));
        if (sortedVariantIds.length > 0) {
          await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM product_variants
            WHERE id = ANY(${sortedVariantIds}::uuid[])
            ORDER BY id ASC
            FOR UPDATE
          `;
          for (const variantId of sortedVariantIds) {
            await tx.productVariant.update({
              where: { id: variantId },
              data: { stockQuantity: { increment: restoreMap.get(variantId)! } },
            });
          }
        }
      }

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole: resolvedRole,
          action: "SUB_ORDER_STATUS_UPDATED",
          entityType: "SUB_ORDER",
          entityId: subOrderId,
          metadata: {
            previousStatus: existing.status,
            newStatus: input.status,
            ...(input.courierName ? { courierName: input.courierName } : {}),
            ...(input.trackingNumber ? { trackingNumber: input.trackingNumber } : {}),
            ...(input.batchExpiryNotes ? { batchExpiryNotes: input.batchExpiryNotes } : {}),
            ...(input.cancellationReason ? { cancellationReason: input.cancellationReason } : {}),
          },
          ipAddress,
        },
        tx,
      );

      return {
        mode: "updated" as const,
        updated: saved,
        buyerEmail: existing.order.user?.email ?? null,
      };
    });

    if (outcome.mode === "prepaid_cancel") {
      await this.paymentsService.refundSubOrder({
        subOrderId,
        actorId: userId,
        actorRole: resolvedRole,
        reason: outcome.reason,
        restoreStock: true,
        targetSubOrderStatus: "CANCELLED",
        auditAction: "SUB_ORDER_STATUS_UPDATED",
        ipAddress,
      });

      if (outcome.buyerEmail) {
        await this.queueProducer.enqueueNotification(
          {
            channel: "EMAIL",
            recipient: outcome.buyerEmail,
            template: "ORDER_CANCELLED",
            data: {
              subOrderNumber: outcome.subOrderNumber,
              orderNumber: outcome.orderNumber,
              status: "CANCELLED",
            },
          },
          { jobId: `suborder:${subOrderId}:CANCELLED` },
        );
      }

      return this.getSubOrder(userId, subOrderId);
    }

    if (outcome.buyerEmail) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "EMAIL",
          recipient: outcome.buyerEmail,
          template: `ORDER_${input.status}`,
          data: {
            subOrderNumber: outcome.updated.subOrderNumber,
            orderNumber: outcome.updated.order.orderNumber,
            status: input.status,
            ...(outcome.updated.courierName ? { courierName: outcome.updated.courierName } : {}),
            ...(outcome.updated.trackingNumber
              ? { trackingNumber: outcome.updated.trackingNumber }
              : {}),
          },
        },
        { jobId: `suborder:${outcome.updated.id}:${input.status}` },
      );
    }

    return this.toDetailDto(outcome.updated);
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

  private toDetailDto(
    row: Prisma.SubOrderGetPayload<{
      include: {
        order: { select: { orderNumber: true; addressSnapshot: true } };
        items: true;
      };
    }>,
  ): SellerSubOrderDetailDto {
    const addr = readAddressSnapshot(row.order.addressSnapshot);
    return {
      id: row.id,
      subOrderNumber: row.subOrderNumber,
      orderNumber: row.order.orderNumber,
      status: row.status,
      itemCount: row.items.reduce((sum, i) => sum + i.quantity, 0),
      subtotalPaise: Number(row.subtotalPaise),
      commissionPaise: Number(row.commissionPaise),
      sellerNetPaise: Number(row.sellerNetPaise),
      destinationCity: addr.destinationCity,
      destinationPincode: addr.destinationPincode,
      recipientName: addr.recipientName,
      courierName: row.courierName,
      trackingNumber: row.trackingNumber,
      cancelledReason: row.cancelledReason,
      deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      items: row.items.map((i) => ({
        id: i.id,
        variantId: i.variantId,
        productTitle: i.productTitle,
        variantName: i.variantName,
        sku: i.sku,
        quantity: i.quantity,
        unitPricePaise: Number(i.unitPricePaise),
        lineTotalPaise: Number(i.lineTotalPaise),
      })),
      allowedNextStatuses: [...getAllowedNextStatuses(row.status)],
    };
  }
}
