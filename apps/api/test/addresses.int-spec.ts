import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AddressesService } from "../src/modules/addresses/addresses.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";
import { createTestCity } from "./helpers/test-factories.js";

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let addressesService: AddressesService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  addressesService = new AddressesService(prisma as unknown as PrismaService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("AddressesService integration (PostgreSQL 16)", () => {
  it("supports CRUD, Jaipur PIN validation, single-default invariant, and IDOR isolation", async () => {
    const city = await createTestCity(prisma);
    await prisma.serviceablePincode.create({
      data: {
        pincode: "302001",
        cityId: city.id,
        areaName: "MI Road",
        isServiceable: true,
      },
    });
    await prisma.serviceablePincode.create({
      data: {
        pincode: "302017",
        cityId: city.id,
        areaName: "Malviya Nagar",
        isServiceable: true,
      },
    });

    const userA = await prisma.user.create({
      data: {
        email: `addr-a-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "User A",
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `addr-b-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "User B",
      },
    });

    // Unserviceable PIN -> 422
    await assert.rejects(
      () =>
        addressesService.create(userA.id, {
          label: "Bad",
          recipientName: "User A",
          recipientPhone: "9876543210",
          line1: "Nowhere 1",
          pincode: "999999",
        }),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );

    const a1 = await addressesService.create(userA.id, {
      label: "Home",
      recipientName: "User A",
      recipientPhone: "9876543210",
      line1: "MI Road 10",
      pincode: "302001",
    });
    assert.equal(a1.isDefault, true);

    const a2 = await addressesService.create(userA.id, {
      label: "Work",
      recipientName: "User A",
      recipientPhone: "9876543210",
      line1: "Malviya Nagar 20",
      pincode: "302017",
      isDefault: true,
    });
    assert.equal(a2.isDefault, true);

    const listA = await addressesService.list(userA.id);
    assert.equal(listA.filter((a) => a.isDefault).length, 1);
    assert.equal(listA[0]?.id, a2.id);

    // IDOR: User B cannot see, update, or delete User A's address
    assert.equal((await addressesService.list(userB.id)).length, 0);
    await assert.rejects(
      () => addressesService.update(userB.id, a2.id, { label: "Steal" }),
      (err: unknown) => err instanceof NotFoundException,
    );
    await assert.rejects(
      () => addressesService.remove(userB.id, a2.id),
      (err: unknown) => err instanceof NotFoundException,
    );

    // Delete default -> promotes a1
    await addressesService.remove(userA.id, a2.id);
    const afterDelete = await addressesService.list(userA.id);
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0]?.id, a1.id);
    assert.equal(afterDelete[0]?.isDefault, true);
  });
});
