import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import type {
  SellerServiceAreaDto,
  UpsertSellerServiceAreasInput,
} from "./dto/seller-portal.openapi.dto.js";

@Injectable()
export class SellerServiceAreasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async listServiceAreas(userId: string): Promise<SellerServiceAreaDto[]> {
    const seller = await this.requireSeller(userId);
    const rows = await this.prisma.sellerServiceArea.findMany({
      where: { sellerId: seller.id },
      include: { pincode: true },
      orderBy: { createdAt: "asc" },
    });

    return rows.map((row) => ({
      id: row.id,
      pincode: row.pincode.pincode,
      areaName: row.pincode.areaName,
      cityId: row.pincode.cityId,
      deliveryFeePaise: Number(row.deliveryFeePaise),
      freeDeliveryAbovePaise:
        row.freeDeliveryAbovePaise !== null ? Number(row.freeDeliveryAbovePaise) : null,
      deliverySpeed: row.deliverySpeed,
      isActive: row.isActive,
    }));
  }

  async upsertServiceAreas(
    userId: string,
    input: UpsertSellerServiceAreasInput,
    actorRole: "SELLER" | "ADMIN" | "CUSTOMER" = "SELLER",
    ipAddress: string | null = null,
  ): Promise<SellerServiceAreaDto[]> {
    const seller = await this.requireSeller(userId);
    const uniquePincodes = [...new Set(input.pincodes)];

    const validPins = await this.prisma.serviceablePincode.findMany({
      where: {
        pincode: { in: uniquePincodes },
        cityId: seller.cityId,
        isServiceable: true,
      },
    });

    const validPinMap = new Map(validPins.map((p) => [p.pincode, p]));
    const invalidPins = uniquePincodes.filter((code) => !validPinMap.has(code));
    if (invalidPins.length > 0) {
      throw new BadRequestException(
        `Invalid, unserviceable, or out-of-city PIN codes: ${invalidPins.join(", ")}`,
      );
    }

    const deliveryFeePaise = BigInt(input.deliveryFeePaise);
    const freeDeliveryAbovePaise =
      input.freeDeliveryAbovePaise !== undefined && input.freeDeliveryAbovePaise !== null
        ? BigInt(input.freeDeliveryAbovePaise)
        : null;

    const results: SellerServiceAreaDto[] = [];
    for (const code of uniquePincodes) {
      const pin = validPinMap.get(code)!;
      const row = await this.prisma.sellerServiceArea.upsert({
        where: { sellerId_pincodeId: { sellerId: seller.id, pincodeId: pin.id } },
        update: {
          deliveryFeePaise,
          freeDeliveryAbovePaise,
          deliverySpeed: input.deliverySpeed,
          isActive: true,
        },
        create: {
          sellerId: seller.id,
          pincodeId: pin.id,
          deliveryFeePaise,
          freeDeliveryAbovePaise,
          deliverySpeed: input.deliverySpeed,
          isActive: true,
        },
      });

      results.push({
        id: row.id,
        pincode: pin.pincode,
        areaName: pin.areaName,
        cityId: pin.cityId,
        deliveryFeePaise: Number(row.deliveryFeePaise),
        freeDeliveryAbovePaise:
          row.freeDeliveryAbovePaise !== null ? Number(row.freeDeliveryAbovePaise) : null,
        deliverySpeed: row.deliverySpeed,
        isActive: row.isActive,
      });
    }

    await this.auditLog.record({
      actorId: userId,
      actorRole,
      action: "SELLER_SERVICE_AREAS_UPSERTED",
      entityType: "SELLER",
      entityId: seller.id,
      metadata: {
        pincodes: uniquePincodes,
        deliveryFeePaise: deliveryFeePaise.toString(),
        freeDeliveryAbovePaise: freeDeliveryAbovePaise?.toString() ?? null,
        deliverySpeed: input.deliverySpeed,
      },
      ipAddress,
    });

    return results;
  }

  async deleteServiceArea(
    userId: string,
    areaId: string,
    actorRole: "SELLER" | "ADMIN" | "CUSTOMER" = "SELLER",
    ipAddress: string | null = null,
  ): Promise<{ deleted: true; id: string }> {
    const seller = await this.requireSeller(userId);
    const existing = await this.prisma.sellerServiceArea.findUnique({ where: { id: areaId } });
    if (!existing) {
      throw new NotFoundException("Service area not found");
    }
    if (existing.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot delete a service area owned by another seller");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.sellerServiceArea.delete({
        where: { id: areaId, sellerId: seller.id },
      });
      await this.auditLog.record(
        {
          actorId: userId,
          actorRole,
          action: "SELLER_SERVICE_AREA_DELETED",
          entityType: "SELLER_SERVICE_AREA",
          entityId: areaId,
          metadata: {
            sellerId: seller.id,
            pincodeId: existing.pincodeId,
          },
          ipAddress,
        },
        tx,
      );
    });
    return { deleted: true, id: areaId };
  }

  private async requireSeller(userId: string): Promise<{ id: string; cityId: string }> {
    const seller = await this.prisma.seller.findUnique({
      where: { userId },
      select: { id: true, cityId: true },
    });
    if (!seller) {
      throw new NotFoundException("Seller profile not found");
    }
    return seller;
  }
}
