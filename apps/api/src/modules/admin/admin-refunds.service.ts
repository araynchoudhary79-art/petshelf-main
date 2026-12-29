import { Injectable } from "@nestjs/common";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import type { AdminRefundBodyInput } from "./dto/admin.openapi.dto.js";

export interface RefundResultDto {
  subOrderId: string;
  refundAmountPaise: string;
  gatewayRefundId: string;
  status: "REFUNDED";
  paymentStatus: "REFUNDED" | "PARTIALLY_REFUNDED";
  stockRestored: boolean;
}

@Injectable()
export class AdminRefundsService {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly queueProducer: QueueProducerService,
  ) {}

  async refundSubOrder(
    adminUserId: string,
    subOrderId: string,
    input: AdminRefundBodyInput,
    ipAddress: string | null = null,
  ): Promise<RefundResultDto> {
    const outcome = await this.paymentsService.refundSubOrder({
      subOrderId,
      actorId: adminUserId,
      actorRole: "ADMIN",
      reason: input.reason,
      ...(input.amountPaise !== undefined ? { amountPaise: BigInt(input.amountPaise) } : {}),
      restoreStock: Boolean(input.restoreStock),
      targetSubOrderStatus: "REFUNDED",
      auditAction: "SUB_ORDER_REFUNDED",
      ipAddress,
    });

    const wholeRupees = outcome.refundAmountPaise / 100n;
    const remPaise = (outcome.refundAmountPaise % 100n).toString().padStart(2, "0");
    const amountINR = `${wholeRupees.toString()}.${remPaise}`;
    if (outcome.buyerEmail) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "EMAIL",
          recipient: outcome.buyerEmail,
          template: "REFUND_PROCESSED",
          data: { subOrderNumber: outcome.subOrderNumber, amountINR, reason: input.reason },
        },
        { jobId: `refund-email:${outcome.subOrderId}` },
      );
    }
    if (outcome.buyerPhone) {
      await this.queueProducer.enqueueNotification(
        {
          channel: "WHATSAPP",
          recipient: outcome.buyerPhone,
          template: "REFUND_PROCESSED",
          data: { subOrderNumber: outcome.subOrderNumber, amountINR, reason: input.reason },
        },
        { jobId: `refund-wa:${outcome.subOrderId}` },
      );
    }

    return {
      subOrderId: outcome.subOrderId,
      refundAmountPaise: outcome.refundAmountPaise.toString(),
      gatewayRefundId: outcome.gatewayRefundId,
      status: "REFUNDED",
      paymentStatus: outcome.paymentStatus,
      stockRestored: outcome.stockRestored,
    };
  }
}
