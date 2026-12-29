import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import type {
  AdminCreateCityDto,
  AdminCreateCityInput,
  AdminCreatePincodeDto,
  AdminCreatePincodeInput,
} from "./dto/admin.openapi.dto.js";

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

@Injectable()
export class AdminGeographyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async createCity(
    adminId: string,
    input: AdminCreateCityInput,
    ipAddress: string | null,
  ): Promise<AdminCreateCityDto & { id: string }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.city.create({
          data: {
            name: input.name,
            state: input.state,
            slug: input.slug,
            isActive: input.isActive,
          },
        });

        await this.auditLog.record(
          {
            actorId: adminId,
            actorRole: "ADMIN",
            action: "ADMIN_CITY_CREATED",
            entityType: "CITY",
            entityId: created.id,
            metadata: {
              name: created.name,
              state: created.state,
              slug: created.slug,
              isActive: created.isActive,
            },
            ipAddress,
          },
          tx,
        );

        return {
          id: created.id,
          name: created.name,
          state: created.state,
          slug: created.slug,
          isActive: created.isActive,
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({
          code: "CITY_SLUG_EXISTS",
          message: `A city with slug "${input.slug}" already exists`,
        });
      }
      throw err;
    }
  }

  async createPincode(
    adminId: string,
    input: AdminCreatePincodeInput,
    ipAddress: string | null,
  ): Promise<AdminCreatePincodeDto & { id: string }> {
    const city = await this.prisma.city.findUnique({
      where: { id: input.cityId },
      select: { id: true },
    });
    if (!city) {
      throw new NotFoundException({
        code: "CITY_NOT_FOUND",
        message: `City "${input.cityId}" not found`,
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.serviceablePincode.create({
          data: {
            pincode: input.pincode,
            cityId: input.cityId,
            areaName: input.zoneName,
            isServiceable: input.isActive,
          },
        });

        await this.auditLog.record(
          {
            actorId: adminId,
            actorRole: "ADMIN",
            action: "ADMIN_PINCODE_CREATED",
            entityType: "SERVICEABLE_PINCODE",
            entityId: created.id,
            metadata: {
              pincode: created.pincode,
              cityId: created.cityId,
              areaName: created.areaName,
              isServiceable: created.isServiceable,
              codEnabled: input.codEnabled,
            },
            ipAddress,
          },
          tx,
        );

        return {
          id: created.id,
          pincode: created.pincode,
          cityId: created.cityId,
          zoneName: created.areaName,
          isActive: created.isServiceable,
          codEnabled: input.codEnabled,
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({
          code: "PINCODE_ALREADY_EXISTS",
          message: `PIN code "${input.pincode}" already exists`,
        });
      }
      throw err;
    }
  }
}
