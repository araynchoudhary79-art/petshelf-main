import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { Address } from "@prisma/client";
import type { PrismaService } from "../../infra/prisma.service.js";
import { AddressesService } from "./addresses.service.js";

function createInMemoryAddressesHarness() {
  const addresses = new Map<string, Address>();
  const serviceable = new Set<string>(["302001", "302017"]);
  let seq = 1;

  const prisma = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    serviceablePincode: {
      findUnique: async (args: { where: { pincode: string } }) =>
        serviceable.has(args.where.pincode) ? { cityId: "city-jaipur", isServiceable: true } : null,
    },
    address: {
      findMany: async (args: { where: { userId: string } }) =>
        [...addresses.values()]
          .filter((a) => a.userId === args.where.userId)
          .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
      findFirst: async (args: { where: { id?: string; userId: string } }) => {
        const items = [...addresses.values()].filter(
          (a) => a.userId === args.where.userId && (!args.where.id || a.id === args.where.id),
        );
        return items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null;
      },
      count: async (args: { where: { userId: string } }) =>
        [...addresses.values()].filter((a) => a.userId === args.where.userId).length,
      create: async (args: { data: Omit<Address, "id" | "createdAt" | "updatedAt"> }) => {
        const now = new Date();
        const row: Address = {
          ...args.data,
          id: `addr-${seq++}`,
          createdAt: now,
          updatedAt: now,
        };
        addresses.set(row.id, row);
        return row;
      },
      updateMany: async (args: {
        where: { userId: string; isDefault?: boolean; id?: { not: string } };
        data: { isDefault: boolean };
      }) => {
        let count = 0;
        for (const a of addresses.values()) {
          if (a.userId !== args.where.userId) continue;
          if (args.where.isDefault !== undefined && a.isDefault !== args.where.isDefault) continue;
          if (args.where.id?.not && a.id === args.where.id.not) continue;
          a.isDefault = args.data.isDefault;
          count++;
        }
        return { count };
      },
      update: async (args: { where: { id: string }; data: Partial<Address> }) => {
        const row = addresses.get(args.where.id);
        if (!row) throw new Error("Not found");
        Object.assign(row, args.data, { updatedAt: new Date() });
        return { ...row };
      },
      delete: async (args: { where: { id: string } }) => {
        const row = addresses.get(args.where.id);
        addresses.delete(args.where.id);
        return row;
      },
    },
  };

  return { service: new AddressesService(prisma as unknown as PrismaService), addresses };
}

describe("AddressesService", () => {
  it("creates first address as default, rejects unserviceable PIN with 422, and enforces single default", async () => {
    const { service } = createInMemoryAddressesHarness();

    await assert.rejects(
      () =>
        service.create("user-1", {
          label: "Home",
          recipientName: "Shahab",
          recipientPhone: "9876543210",
          line1: "Some Street 123",
          pincode: "999999",
        }),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );

    const a1 = await service.create("user-1", {
      label: "Home",
      recipientName: "Shahab",
      recipientPhone: "9876543210",
      line1: "MI Road 12",
      pincode: "302001",
    });
    assert.equal(a1.isDefault, true);

    const a2 = await service.create("user-1", {
      label: "Work",
      recipientName: "Shahab",
      recipientPhone: "9876543210",
      line1: "Malviya Nagar 44",
      pincode: "302017",
      isDefault: true,
    });
    assert.equal(a2.isDefault, true);

    const list = await service.list("user-1");
    assert.equal(list.filter((a) => a.isDefault).length, 1);
    assert.equal(list[0]?.id, a2.id);

    // Deleting default promotes remaining address
    await service.remove("user-1", a2.id);
    const afterDelete = await service.list("user-1");
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0]?.id, a1.id);
    assert.equal(afterDelete[0]?.isDefault, true);
  });

  it("blocks cross-user IDOR update and delete with 404 ADDRESS_NOT_FOUND", async () => {
    const { service } = createInMemoryAddressesHarness();
    const owned = await service.create("user-a", {
      label: "Home",
      recipientName: "User A",
      recipientPhone: "9876543210",
      line1: "MI Road 1",
      pincode: "302001",
    });

    await assert.rejects(
      () => service.update("user-b", owned.id, { label: "Hijacked" }),
      (err: unknown) => err instanceof NotFoundException,
    );
    await assert.rejects(
      () => service.remove("user-b", owned.id),
      (err: unknown) => err instanceof NotFoundException,
    );
  });
});
