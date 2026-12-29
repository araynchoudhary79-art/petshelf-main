import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import type { CustomerCancelOrderInput, CustomerOrdersQuery } from "./dto/orders.openapi.dto.js";

const CANCELLABLE_STATUSES = new Set<string>(["PENDING_PAYMENT", "CONFIRMED", "PACKED"]);

export interface CustomerOrderItemView {
  id: string;
  variantId: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export interface CustomerSubOrderView {
  id: string;
  subOrderNumber: string;
  sellerId: string;
  sellerName: string;
  status: string;
  subtotalPaise: number;
  deliveryFeePaise: number;
  commissionPaise: number;
  sellerNetPaise: number;
  courierName: string | null;
  trackingNumber: string | null;
  deliveredAt: string | null;
  cancelledReason: string | null;
  canCancel: boolean;
  items: CustomerOrderItemView[];
}

export interface CustomerOrderDetailView {
  id: string;
  orderNumber: string;
  status: string;
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
  addressSnapshot: unknown;
  payment: {
    status: string;
    provider: string;
    amountPaise: number;
  } | null;
  subOrders: CustomerSubOrderView[];
  createdAt: string;
}

export interface CustomerOrderSummaryView {
  id: string;
  orderNumber: string;
  status: string;
  itemCount: number;
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
  subOrders: Array<{
    id: string;
    subOrderNumber: string;
    status: string;
    sellerName: string;
    canCancel: boolean;
  }>;
  createdAt: string;
}

@Injectable()
export class CustomerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly queueProducer: QueueProducerService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async listOrders(
    userId: string,
    query: CustomerOrdersQuery,
  ): Promise<{ data: CustomerOrderSummaryView[]; meta: PaginationMetaDto }> {
    const where: Prisma.OrderWhereInput = {
      userId,
      ...(query.status ? { subOrders: { some: { status: query.status } } } : {}),
    };

    const total = await this.prisma.order.count({ where });
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    if (total === 0 || (query.page - 1) * query.limit >= total) {
      return { data: [], meta: { page: query.page, limit: query.limit, total, totalPages } };
    }

    const rows = await this.prisma.order.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        subOrders: {
          include: {
            seller: { select: { businessName: true } },
            items: { select: { quantity: true } },
          },
        },
      },
    });

    return {
      data: rows.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        itemCount: order.subOrders.reduce(
          (sum, so) => sum + so.items.reduce((s, i) => s + i.quantity, 0),
          0,
        ),
        subtotalPaise: Number(order.subtotalPaise),
        discountPaise: Number(order.discountPaise),
        shippingPaise: Number(order.deliveryFeePaise),
        taxPaise: 0,
        totalPaise: Number(order.totalPaise),
        subOrders: order.subOrders.map((so) => ({
          id: so.id,
          subOrderNumber: so.subOrderNumber,
          status: so.status,
          sellerName: so.seller.businessName,
          canCancel: CANCELLABLE_STATUSES.has(so.status),
        })),
        createdAt: order.createdAt.toISOString(),
      })),
      meta: { page: query.page, limit: query.limit, total, totalPages },
    };
  }

  async getOrder(userId: string, orderId: string): Promise<CustomerOrderDetailView> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payments: { orderBy: { createdAt: "desc" }, take: 1 },
        subOrders: {
          include: {
            seller: { select: { businessName: true } },
            items: true,
          },
        },
      },
    });

    if (!order) throw new NotFoundException("Order not found");
    if (order.userId !== userId) {
      throw new ForbiddenException("Cannot access an order owned by another user");
    }

    return this.toDetailView(order);
  }

  async cancelOrder(
    userId: string,
    actorRole: string,
    orderId: string,
    input: CustomerCancelOrderInput,
    ipAddress: string | null = null,
  ): Promise<CustomerOrderDetailView> {
    const reason = input.reason?.trim() || "Cancelled by customer";
    const resolvedRole: "ADMIN" | "CUSTOMER" = actorRole === "ADMIN" ? "ADMIN" : "CUSTOMER";

    // First inspect order ownership & payment status under a short row lock
    const plan = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE
      `;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          user: { select: { email: true } },
          payments: { orderBy: { createdAt: "desc" }, take: 1 },
          subOrders: {
            include: {
              seller: { select: { businessName: true } },
              items: true,
            },
          },
        },
      });
      if (!order) throw new NotFoundException("Order not found");
      if (order.userId !== userId) {
        throw new ForbiddenException("Cannot cancel an order owned by another user");
      }

      const targets = input.subOrderIds?.length
        ? order.subOrders.filter((so) => input.subOrderIds!.includes(so.id))
        : order.subOrders;

      if (targets.length === 0) {
        throw new BadRequestException("No matching sub-orders found for cancellation");
      }

      const sortedTargetIds = [...targets.map((so) => so.id)].sort();
      const lockedSubs = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text AS status
        FROM sub_orders
        WHERE id = ANY(${sortedTargetIds}::uuid[])
        ORDER BY id ASC
        FOR UPDATE
      `;
      const lockedStatusById = new Map(lockedSubs.map((r) => [r.id, r.status]));
      const nonCancellable = targets.filter(
        (so) => !CANCELLABLE_STATUSES.has(lockedStatusById.get(so.id) ?? so.status),
      );
      if (nonCancellable.length > 0) {
        throw new ConflictException(
          `Sub-order(s) ${nonCancellable.map((so) => so.subOrderNumber).join(", ")} cannot be cancelled after shipping; please request a return after delivery.`,
        );
      }

      const latestPaymentStatus = order.payments[0]?.status;
      const isPrepaid =
        latestPaymentStatus === "CAPTURED" || latestPaymentStatus === "PARTIALLY_REFUNDED";

      if (isPrepaid) {
        return {
          mode: "prepaid" as const,
          targetIds: sortedTargetIds,
          orderNumber: order.orderNumber,
          buyerEmail: order.user?.email ?? null,
        };
      }

      // Unpaid order: cancel + restore stock atomically under sorted FOR UPDATE variant locks
      for (const so of targets) {
        await tx.subOrder.update({
          where: { id: so.id },
          data: { status: "CANCELLED", cancelledReason: reason },
        });
      }

      const stockRestoreMap = new Map<string, number>();
      for (const so of targets) {
        for (const item of so.items) {
          stockRestoreMap.set(
            item.variantId,
            (stockRestoreMap.get(item.variantId) ?? 0) + item.quantity,
          );
        }
      }

      const sortedVariantIds = [...stockRestoreMap.keys()].sort((a, b) => a.localeCompare(b));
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
            data: { stockQuantity: { increment: stockRestoreMap.get(variantId)! } },
          });
        }
      }

      const allCancelled = order.subOrders.every(
        (so) => so.status === "CANCELLED" || sortedTargetIds.includes(so.id),
      );
      if (allCancelled) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "CANCELLED" },
        });
      }

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole: resolvedRole,
          action: "CUSTOMER_ORDER_CANCELLED",
          entityType: "ORDER",
          entityId: order.id,
          metadata: { cancelledSubOrderIds: sortedTargetIds, reason },
          ipAddress,
        },
        tx,
      );

      const refreshed = {
        ...order,
        status: allCancelled ? "CANCELLED" : order.status,
        subOrders: order.subOrders.map((so) =>
          sortedTargetIds.includes(so.id)
            ? { ...so, status: "CANCELLED" as const, cancelledReason: reason }
            : so,
        ),
      };

      return {
        mode: "unpaid" as const,
        targetIds: sortedTargetIds,
        orderNumber: order.orderNumber,
        buyerEmail: order.user?.email ?? null,
        updatedOrder: refreshed,
      };
    });

    if (plan.mode === "prepaid") {
      // Execute gateway refund + ledger reversal + locked stock restore without holding outer lock
      for (const subOrderId of plan.targetIds) {
        await this.paymentsService.refundSubOrder({
          subOrderId,
          actorId: userId,
          actorRole: resolvedRole,
          reason,
          restoreStock: true,
          targetSubOrderStatus: "CANCELLED",
          auditAction: "CUSTOMER_ORDER_CANCELLED",
          ipAddress,
        });
      }

      if (plan.buyerEmail) {
        await this.queueProducer.enqueueNotification(
          {
            channel: "EMAIL",
            recipient: plan.buyerEmail,
            template: "ORDER_CANCELLED",
            data: {
              orderNumber: plan.orderNumber,
              cancelledSubOrderIds: plan.targetIds,
              reason,
              isPrepaid: true,
            },
          },
          { jobId: `order-cancel:${orderId}:${plan.targetIds.length}` },
        );
      }

      return this.getOrder(userId, orderId);
    }

    if (plan.buyerEmail) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "EMAIL",
          recipient: plan.buyerEmail,
          template: "ORDER_CANCELLED",
          data: {
            orderNumber: plan.orderNumber,
            cancelledSubOrderIds: plan.targetIds,
            reason,
            isPrepaid: false,
          },
        },
        { jobId: `order-cancel:${orderId}:${plan.targetIds.length}` },
      );
    }

    return this.toDetailView(plan.updatedOrder);
  }

  private toDetailView(
    order: Prisma.OrderGetPayload<{
      include: {
        payments: true;
        subOrders: {
          include: {
            seller: { select: { businessName: true } };
            items: true;
          };
        };
      };
    }>,
  ): CustomerOrderDetailView {
    const payment = order.payments[0] ?? null;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      subtotalPaise: Number(order.subtotalPaise),
      discountPaise: Number(order.discountPaise),
      shippingPaise: Number(order.deliveryFeePaise),
      taxPaise: 0,
      totalPaise: Number(order.totalPaise),
      addressSnapshot: order.addressSnapshot,
      payment: payment
        ? {
            status: payment.status,
            provider: payment.provider,
            amountPaise: Number(payment.amountPaise),
          }
        : null,
      subOrders: order.subOrders.map((so) => ({
        id: so.id,
        subOrderNumber: so.subOrderNumber,
        sellerId: so.sellerId,
        sellerName: so.seller.businessName,
        status: so.status,
        subtotalPaise: Number(so.subtotalPaise),
        deliveryFeePaise: Number(so.deliveryFeePaise),
        commissionPaise: Number(so.commissionPaise),
        sellerNetPaise: Number(so.sellerNetPaise),
        courierName: so.courierName,
        trackingNumber: so.trackingNumber,
        deliveredAt: so.deliveredAt ? so.deliveredAt.toISOString() : null,
        cancelledReason: so.cancelledReason,
        canCancel: CANCELLABLE_STATUSES.has(so.status),
        items: so.items.map((item) => ({
          id: item.id,
          variantId: item.variantId,
          productTitle: item.productTitle,
          variantName: item.variantName,
          sku: item.sku,
          quantity: item.quantity,
          unitPricePaise: Number(item.unitPricePaise),
          lineTotalPaise: Number(item.lineTotalPaise),
        })),
      })),
      createdAt: order.createdAt.toISOString(),
    };
  }
}
