import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Seller } from "@prisma/client";
import { EncryptionService } from "../../common/crypto/encryption.service.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import type {
  SellerOnboardingInput,
  SellerOnboardingStatusDto,
  SellerProfileDto,
  UpdateSellerProfileInput,
} from "./dto/seller-portal.openapi.dto.js";

const DEFAULT_COMMISSION_BPS = 1000;

export function maskPan(pan: string): string {
  if (pan.length < 6) return "**********";
  return `${pan.slice(0, 5)}****${pan.slice(-1)}`;
}

export function slugifyBusinessName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

@Injectable()
export class SellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly auditLog: AuditLogService,
  ) {}

  async submitOnboarding(
    userId: string,
    actorRole: string,
    input: SellerOnboardingInput,
    ipAddress: string | null = null,
  ): Promise<SellerProfileDto> {
    const city = await this.prisma.city.findUnique({ where: { id: input.cityId } });
    if (!city || !city.isActive) {
      throw new BadRequestException("Selected city does not exist or is not active");
    }

    const existing = await this.prisma.seller.findUnique({ where: { userId } });
    if (
      existing &&
      (existing.kycStatus === "APPROVED" ||
        existing.kycStatus === "PENDING" ||
        existing.kycStatus === "UNDER_REVIEW")
    ) {
      throw new ConflictException(
        `Seller onboarding already exists with status ${existing.kycStatus}`,
      );
    }

    const slug = input.slug ?? slugifyBusinessName(input.businessName);
    const panEncrypted = this.encryption.encrypt(input.pan, `${userId}:pan`);

    const saved = await this.prisma.$transaction(async (tx) => {
      const seller = existing
        ? await tx.seller.update({
            where: { userId },
            data: {
              businessName: input.businessName,
              slug,
              cityId: input.cityId,
              gstin: input.gstin ?? null,
              panEncrypted,
              kycStatus: "PENDING",
              kycRejectionReason: null,
              kycDocKeys: input.kycDocKeys,
              pickupAddress: input.pickupAddress,
              pickupPincode: input.pickupPincode,
              isActive: false,
            },
          })
        : await tx.seller.create({
            data: {
              userId,
              businessName: input.businessName,
              slug,
              cityId: input.cityId,
              gstin: input.gstin ?? null,
              panEncrypted,
              kycStatus: "PENDING",
              kycDocKeys: input.kycDocKeys,
              commissionBps: DEFAULT_COMMISSION_BPS,
              pickupAddress: input.pickupAddress,
              pickupPincode: input.pickupPincode,
              isActive: false,
            },
          });

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole: actorRole === "ADMIN" || actorRole === "SELLER" ? actorRole : "CUSTOMER",
          action: existing ? "SELLER_ONBOARDING_RESUBMITTED" : "SELLER_ONBOARDING_SUBMITTED",
          entityType: "Seller",
          entityId: seller.id,
          metadata: { cityId: seller.cityId, kycStatus: seller.kycStatus },
          ipAddress,
        },
        tx,
      );

      return seller;
    });

    return this.toProfileDto(saved, maskPan(input.pan));
  }

  async getOnboardingStatus(userId: string): Promise<SellerOnboardingStatusDto> {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) {
      return {
        hasProfile: false,
        sellerId: null,
        businessName: null,
        kycStatus: null,
        kycRejectionReason: null,
        isActive: false,
      };
    }

    return {
      hasProfile: true,
      sellerId: seller.id,
      businessName: seller.businessName,
      kycStatus: seller.kycStatus,
      kycRejectionReason: seller.kycRejectionReason,
      isActive: seller.isActive,
    };
  }

  async getProfile(userId: string): Promise<SellerProfileDto> {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) {
      throw new NotFoundException("Seller profile not found");
    }
    return this.toProfileDto(seller, this.tryMaskEncryptedPan(seller));
  }

  async updateProfile(userId: string, input: UpdateSellerProfileInput): Promise<SellerProfileDto> {
    const existing = await this.prisma.seller.findUnique({ where: { userId } });
    if (!existing) {
      throw new NotFoundException("Seller profile not found");
    }

    const updated = await this.prisma.seller.update({
      where: { userId },
      data: {
        ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
        ...(input.pickupAddress !== undefined ? { pickupAddress: input.pickupAddress } : {}),
        ...(input.pickupPincode !== undefined ? { pickupPincode: input.pickupPincode } : {}),
      },
    });

    return this.toProfileDto(updated, this.tryMaskEncryptedPan(updated));
  }

  private tryMaskEncryptedPan(seller: Seller): string | null {
    if (!seller.panEncrypted) return null;
    try {
      const plaintext = this.encryption.decrypt(seller.panEncrypted, `${seller.userId}:pan`);
      return maskPan(plaintext);
    } catch {
      return "**********";
    }
  }

  private toProfileDto(seller: Seller, maskedPan: string | null): SellerProfileDto {
    return {
      id: seller.id,
      businessName: seller.businessName,
      slug: seller.slug,
      cityId: seller.cityId,
      gstin: seller.gstin,
      maskedPan,
      kycStatus: seller.kycStatus,
      commissionBps: seller.commissionBps,
      pickupAddress: seller.pickupAddress,
      pickupPincode: seller.pickupPincode,
      isActive: seller.isActive,
      kycDocKeys: seller.kycDocKeys,
      updatedAt: seller.updatedAt.toISOString(),
    };
  }
}
