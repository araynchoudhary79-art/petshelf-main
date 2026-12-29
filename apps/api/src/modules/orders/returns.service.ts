import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { isConsumableCategory } from "../catalog/products.service.js";
import type {
  CreateReturnRequestInput,
  ReturnRequestResponseDto,
} from "./dto/orders.openapi.dto.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type AdminReturnDecisionStatus = "APPROVED" | "REJECTED" | "REFUNDED";

@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly queueProducer: QueueProducerService,
  ) {}

  async requestReturn(
    userId: string,
    actorRole: "SYSTEM" | "CUSTOMER" | "SELLER" | "ADMIN",
    subOrderId: string,
    input: CreateReturnRequestInput,
    ipAddress: string | null = null,
  ): Promise<ReturnRequestResponseDto> {
    const { response, buyerEmail, buyerPhone } = await this.prisma.$transaction(async (tx) => {
      const subOrder = await tx.subOrder.findUnique({
        where: { id: subOrderId },
        include: {
          order: {
            select: {
              id: true,
              userId: true,
              user: { select: { email: true, phone: true } },
            },
          },
          items: {
            include: {
              variant: {
                include: {
                  product: {
                    include: {
                      category: { select: { slug: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!subOrder) {
        throw new NotFoundException("Sub-order not found");
      }
      if (subOrder.order.userId !== userId && actorRole !== "ADMIN") {
        throw new ForbiddenException("You do not have permission to return this sub-order");
      }
      if (
        subOrder.status === "RETURN_REQUESTED" ||
        subOrder.status === "RETURNED" ||
        subOrder.status === "REFUNDED"
      ) {
        throw new ConflictException(`Sub-order is already in ${subOrder.status} status`);
      }
      if (subOrder.status !== "DELIVERED" || !subOrder.deliveredAt) {
        throw new BadRequestException("Only delivered sub-orders are eligible for return");
      }

      const relevantItems =
        input.itemIds && input.itemIds.length > 0
          ? subOrder.items.filter((item) => input.itemIds!.includes(item.id))
          : subOrder.items;

      if (input.itemIds && input.itemIds.length > 0 && relevantItems.length === 0) {
        throw new BadRequestException("None of the specified itemIds belong to this sub-order");
      }

      const isConsumable = relevantItems.some((item) =>
        isConsumableCategory(item.variant.product.category.slug),
      );
      const returnWindowDays = isConsumable ? 2 : 7;

      const elapsedMs = Date.now() - subOrder.deliveredAt.getTime();
      if (elapsedMs > returnWindowDays * MS_PER_DAY) {
        throw new BadRequestException(
          `RETURN_WINDOW_EXPIRED: ${returnWindowDays}-day return window has passed`,
        );
      }

      const photoUrls = input.photoUrls ?? [];
      if (isConsumable && photoUrls.length === 0) {
        throw new BadRequestException(
          "Photo proof is required for consumable pet food/treat returns within 48 hours",
        );
      }

      await tx.subOrder.update({
        where: { id: subOrder.id },
        data: { status: "RETURN_REQUESTED" },
      });

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole,
          action: "SUB_ORDER_RETURN_REQUESTED",
          entityType: "SUB_ORDER",
          entityId: subOrder.id,
          metadata: {
            reason: input.reason,
            photoUrls,
            itemIds: input.itemIds ?? [],
            returnWindowDays,
            isConsumable,
          },
          ipAddress,
        },
        tx,
      );

      return {
        response: {
          subOrderId: subOrder.id,
          subOrderNumber: subOrder.subOrderNumber,
          status: "RETURN_REQUESTED",
          returnWindowDays,
          isConsumable,
        },
        buyerEmail: subOrder.order.user?.email ?? null,
        buyerPhone: subOrder.order.user?.phone ?? null,
      };
    });

    if (buyerEmail) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "EMAIL",
          recipient: buyerEmail,
          template: "RETURN_REQUESTED",
          data: {
            subOrderNumber: response.subOrderNumber,
            reason: input.reason,
            returnWindowDays: response.returnWindowDays,
          },
        },
        { jobId: `return-email:${response.subOrderId}` },
      );
    }
    if (buyerPhone) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "WHATSAPP",
          recipient: buyerPhone,
          template: "RETURN_REQUESTED",
          data: {
            subOrderNumber: response.subOrderNumber,
            reason: input.reason,
            returnWindowDays: response.returnWindowDays,
          },
        },
        { jobId: `return-wa:${response.subOrderId}` },
      );
    }

    return response;
  }

  async decideReturn(
    adminUserId: string,
    subOrderId: string,
    decision: { status: AdminReturnDecisionStatus; reason?: string | undefined },
    ipAddress: string | null = null,
  ): Promise<{ id: string; status: string }> {
    return this.prisma.$transaction(async (tx) => {
      const subOrder = await tx.subOrder.findUnique({
        where: { id: subOrderId },
        select: { id: true, status: true },
      });
      if (!subOrder) {
        throw new NotFoundException("Sub-order not found");
      }
      if (subOrder.status !== "RETURN_REQUESTED") {
        throw new ConflictException(
          `Cannot decide return for sub-order in ${subOrder.status} status`,
        );
      }
      if (decision.status === "REFUNDED") {
        throw new BadRequestException({
          code: "USE_REFUND_FLOW",
          message:
            "Return refunds must be executed via AdminRefundsService / PaymentsService.refundSubOrder so gateway and ledger reversals stay atomic.",
        });
      }

      const nextStatus = decision.status === "APPROVED" ? "RETURNED" : "DELIVERED";

      await tx.subOrder.update({
        where: { id: subOrder.id },
        data: { status: nextStatus },
      });

      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: `RETURN_${decision.status}`,
          entityType: "SUB_ORDER",
          entityId: subOrder.id,
          metadata: {
            previousStatus: subOrder.status,
            newStatus: nextStatus,
            reason: decision.reason ?? null,
          },
          ipAddress,
        },
        tx,
      );

      return { id: subOrder.id, status: nextStatus };
    });
  }
}
