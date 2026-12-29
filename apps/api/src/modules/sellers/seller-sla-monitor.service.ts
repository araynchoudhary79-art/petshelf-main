import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";

@Injectable()
export class SellerSlaMonitorService {
  private readonly logger = new Logger(SellerSlaMonitorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queueProducer: QueueProducerService,
  ) {}

  async scanOverdueConfirmedSubOrders(
    cutoffHours = 24,
  ): Promise<{ scanned: number; alerted: number; subOrderIds: string[] }> {
    const cutoffDate = new Date(Date.now() - cutoffHours * 60 * 60 * 1000);
    const overdue = await this.prisma.subOrder.findMany({
      where: {
        status: "CONFIRMED",
        createdAt: { lte: cutoffDate },
        seller: { kycStatus: "APPROVED", isActive: true },
      },
      include: {
        seller: { select: { id: true, user: { select: { email: true } } } },
      },
    });

    let alerted = 0;
    const subOrderIds: string[] = [];

    for (const so of overdue) {
      subOrderIds.push(so.id);
      const hoursOverdue = Math.max(
        cutoffHours,
        Math.floor((Date.now() - so.createdAt.getTime()) / (60 * 60 * 1000)),
      );
      this.logger.warn(
        {
          subOrderId: so.id,
          subOrderNumber: so.subOrderNumber,
          sellerId: so.sellerId,
          hoursOverdue,
        },
        "Sub-order exceeded 24h packing SLA",
      );

      const email = so.seller.user?.email;
      if (email) {
        await this.queueProducer.enqueueNotification(
          {
            channel: "EMAIL",
            recipient: email,
            template: "SELLER_SLA_REMINDER",
            data: { subOrderNumber: so.subOrderNumber, hoursOverdue },
          },
          { jobId: `sla-24h:${so.id}` },
        );
        alerted++;
      }
    }

    return { scanned: overdue.length, alerted, subOrderIds };
  }
}
