import { Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { CreateAddressInput, UpdateAddressInput } from "@petshelf/shared-types";
import type { Address } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<Address[]> {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  }

  async create(userId: string, input: CreateAddressInput): Promise<Address> {
    const serviceable = await this.requireServiceablePincode(input.pincode);

    return this.prisma.$transaction(async (tx) => {
      const existingCount = await tx.address.count({ where: { userId } });
      const shouldBeDefault = input.isDefault === true || existingCount === 0;

      if (shouldBeDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId,
          cityId: serviceable.cityId,
          label: input.label,
          recipientName: input.recipientName,
          recipientPhone: input.recipientPhone,
          line1: input.line1,
          line2: input.line2 ?? null,
          landmark: input.landmark ?? null,
          pincode: input.pincode,
          isDefault: shouldBeDefault,
        },
      });
    });
  }

  async update(userId: string, addressId: string, input: UpdateAddressInput): Promise<Address> {
    const existing = await this.prisma.address.findFirst({
      where: { id: addressId, userId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: "ADDRESS_NOT_FOUND",
        message: "Address not found",
      });
    }

    let cityId = existing.cityId;
    if (input.pincode !== undefined && input.pincode !== existing.pincode) {
      const serviceable = await this.requireServiceablePincode(input.pincode);
      cityId = serviceable.cityId;
    }

    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault === true) {
        await tx.address.updateMany({
          where: { userId, isDefault: true, id: { not: addressId } },
          data: { isDefault: false },
        });
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.recipientName !== undefined ? { recipientName: input.recipientName } : {}),
          ...(input.recipientPhone !== undefined ? { recipientPhone: input.recipientPhone } : {}),
          ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
          ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
          ...(input.landmark !== undefined ? { landmark: input.landmark } : {}),
          ...(input.pincode !== undefined ? { pincode: input.pincode, cityId } : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        },
      });
    });
  }

  async remove(userId: string, addressId: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.address.findFirst({
      where: { id: addressId, userId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: "ADDRESS_NOT_FOUND",
        message: "Address not found",
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id: addressId } });

      if (existing.isDefault) {
        const replacement = await tx.address.findFirst({
          where: { userId },
          orderBy: { updatedAt: "desc" },
        });
        if (replacement) {
          await tx.address.update({
            where: { id: replacement.id },
            data: { isDefault: true },
          });
        }
      }
    });

    return { deleted: true, id: addressId };
  }

  private async requireServiceablePincode(pincode: string): Promise<{ cityId: string }> {
    const record = await this.prisma.serviceablePincode.findUnique({
      where: { pincode },
      select: { cityId: true, isServiceable: true },
    });

    if (!record || !record.isServiceable) {
      throw new UnprocessableEntityException({
        code: "PINCODE_NOT_SERVICEABLE",
        message: `Pincode ${pincode} is not currently serviceable`,
      });
    }

    return { cityId: record.cityId };
  }
}
