import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import type {
  AdminUserStatusResponseDto,
  AdminUserStatusUpdateInput,
} from "./dto/admin.openapi.dto.js";

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    input: AdminUserStatusUpdateInput,
    ipAddress: string | null = null,
  ): Promise<AdminUserStatusResponseDto> {
    if (adminUserId === targetUserId) {
      throw new BadRequestException("Admin cannot change status of their own account");
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: targetUserId },
        include: { seller: true },
      });
      if (!existing) {
        throw new NotFoundException("User not found");
      }
      if (existing.isActive === input.isActive) {
        throw new ConflictException(
          `User account is already ${input.isActive ? "active" : "suspended"}`,
        );
      }

      await tx.user.update({
        where: { id: targetUserId },
        data: { isActive: input.isActive },
      });

      let revokedTokensCount = 0;
      let sellerDeactivated = false;

      if (!input.isActive) {
        const revoked = await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        revokedTokensCount = revoked.count;

        if (existing.seller) {
          await tx.seller.update({
            where: { id: existing.seller.id },
            data: {
              isActive: false,
              ...(existing.seller.kycStatus === "APPROVED"
                ? {
                    kycStatus: "SUSPENDED",
                    kycRejectionReason: input.reason ?? null,
                  }
                : {}),
            },
          });
          sellerDeactivated = true;
        }
      }

      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: input.isActive ? "USER_ACTIVATED" : "USER_SUSPENDED",
          entityType: "USER",
          entityId: targetUserId,
          metadata: {
            previousIsActive: existing.isActive,
            newIsActive: input.isActive,
            ...(input.reason ? { reason: input.reason } : {}),
            revokedTokensCount,
          },
          ipAddress,
        },
        tx,
      );

      return {
        id: targetUserId,
        isActive: input.isActive,
        revokedTokensCount,
        sellerDeactivated,
      };
    });
  }
}
