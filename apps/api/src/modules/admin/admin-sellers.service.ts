import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { EncryptionService } from "../../common/crypto/encryption.service.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { maskPan } from "../sellers/sellers.service.js";
import type {
  AdminKycUpdateInput,
  AdminSellerItemDto,
  AdminSellersQuery,
} from "./dto/admin.openapi.dto.js";

type SellerWithRelations = Prisma.SellerGetPayload<{
  include: {
    user: { select: { id: true; email: true; phone: true; role: true; isActive: true } };
    city: { select: { id: true; name: true; state: true; slug: true } };
  };
}>;

@Injectable()
export class AdminSellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly auditLog: AuditLogService,
    private readonly queueProducer: QueueProducerService,
  ) {}

  async listSellers(
    query: AdminSellersQuery,
  ): Promise<{ data: AdminSellerItemDto[]; meta: PaginationMetaDto }> {
    const where: Prisma.SellerWhereInput = {
      ...(query.kycStatus ? { kycStatus: query.kycStatus } : {}),
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.q
        ? {
            OR: [
              { businessName: { contains: query.q, mode: "insensitive" } },
              { user: { email: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.seller.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, email: true, phone: true, role: true, isActive: true } },
          city: { select: { id: true, name: true, state: true, slug: true } },
        },
      }),
      this.prisma.seller.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toItemDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async updateKyc(
    adminUserId: string,
    sellerId: string,
    input: AdminKycUpdateInput,
    ipAddress: string | null = null,
  ): Promise<AdminSellerItemDto> {
    const { updated, previousStatus } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.seller.findUnique({
        where: { id: sellerId },
        include: {
          user: { select: { id: true, email: true, phone: true, role: true, isActive: true } },
          city: { select: { id: true, name: true, state: true, slug: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException("Seller not found");
      }
      if (existing.kycStatus === input.status) {
        throw new ConflictException(`Seller KYC is already ${input.status}`);
      }

      const isApproved = input.status === "APPROVED";
      const seller = await tx.seller.update({
        where: { id: sellerId },
        data: {
          kycStatus: input.status,
          kycRejectionReason:
            input.status === "REJECTED" || input.status === "SUSPENDED"
              ? (input.reason ?? null)
              : null,
          isActive: isApproved,
          approvedAt: isApproved ? new Date() : existing.approvedAt,
        },
        include: {
          user: { select: { id: true, email: true, phone: true, role: true, isActive: true } },
          city: { select: { id: true, name: true, state: true, slug: true } },
        },
      });

      if (isApproved && seller.user.role === "CUSTOMER") {
        await tx.user.update({
          where: { id: seller.user.id },
          data: { role: "SELLER" },
        });
        seller.user.role = "SELLER";
      }

      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: "SELLER_KYC_UPDATED",
          entityType: "SELLER",
          entityId: seller.id,
          metadata: {
            previousStatus: existing.kycStatus,
            newStatus: input.status,
            ...(input.reason ? { reason: input.reason } : {}),
          },
          ipAddress,
        },
        tx,
      );

      return { updated: seller, previousStatus: existing.kycStatus };
    });

    if (
      updated.user.email &&
      (input.status === "APPROVED" || input.status === "REJECTED") &&
      previousStatus !== input.status
    ) {
      await this.queueProducer.enqueueNotification({
        channel: "EMAIL",
        recipient: updated.user.email,
        template: input.status === "APPROVED" ? "SELLER_KYC_APPROVED" : "SELLER_KYC_REJECTED",
        data: {
          businessName: updated.businessName,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      });
    }

    return this.toItemDto(updated);
  }

  private toItemDto(seller: SellerWithRelations): AdminSellerItemDto {
    let maskedPan: string | null = null;
    if (seller.panEncrypted) {
      try {
        maskedPan = maskPan(this.encryption.decrypt(seller.panEncrypted, `${seller.userId}:pan`));
      } catch {
        maskedPan = "**********";
      }
    }

    return {
      id: seller.id,
      businessName: seller.businessName,
      slug: seller.slug,
      gstin: seller.gstin,
      maskedPan,
      kycStatus: seller.kycStatus,
      kycRejectionReason: seller.kycRejectionReason,
      kycDocKeys: seller.kycDocKeys,
      commissionBps: seller.commissionBps,
      isActive: seller.isActive,
      owner: seller.user,
      city: seller.city,
      updatedAt: seller.updatedAt.toISOString(),
    };
  }
}
