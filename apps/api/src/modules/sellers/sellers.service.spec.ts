import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { EncryptionService } from "../../common/crypto/encryption.service.js";
import type { EnvConfigService } from "../../config/env-config.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { SellerServiceAreasService } from "./seller-service-areas.service.js";
import { SellersService } from "./sellers.service.js";

const TEST_KEY_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const JAIPUR_ID = "10000000-0000-4000-8000-000000000001";
const USER_ID = "40000000-0000-4000-8000-000000000010";
const SELLER_ID = "50000000-0000-4000-8000-000000000010";
const OTHER_SELLER_ID = "50000000-0000-4000-8000-000000000099";

function createEncryption(): EncryptionService {
  return new EncryptionService({ encryptionKeyHex: TEST_KEY_HEX } as unknown as EnvConfigService);
}

describe("SellersService", () => {
  it("onboards a new seller as PENDING, encrypts PAN with AES-256-GCM, and never leaks plaintext PAN", async () => {
    const encryption = createEncryption();
    let savedPanEncrypted: string | null = null;
    const auditActions: string[] = [];

    const prisma = {
      city: { findUnique: async () => ({ id: JAIPUR_ID, isActive: true }) },
      seller: { findUnique: async () => null },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          seller: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              savedPanEncrypted = data.panEncrypted as string;
              return {
                id: SELLER_ID,
                ...data,
                kycRejectionReason: null,
                approvedAt: null,
                createdAt: new Date("2026-12-26T10:00:00.000Z"),
                updatedAt: new Date("2026-12-26T10:00:00.000Z"),
              };
            },
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const service = new SellersService(prisma, encryption, auditLog);
    const result = await service.submitOnboarding(USER_ID, "CUSTOMER", {
      businessName: "PinkCity Pet Supplies",
      cityId: JAIPUR_ID,
      pan: "ABCDE1234F",
      gstin: "08ABCDE1234F1Z5",
      pickupAddress: "Shop 14, Vaishali Nagar, Jaipur",
      pickupPincode: "302021",
      kycDocKeys: ["kyc/pan.webp"],
    });

    assert.equal(result.kycStatus, "PENDING");
    assert.equal(result.maskedPan, "ABCDE****F");
    assert.equal("pan" in result, false);
    assert.equal("panEncrypted" in result, false);
    assert.ok(savedPanEncrypted);
    assert.notEqual(savedPanEncrypted, "ABCDE1234F");
    assert.equal(encryption.decrypt(savedPanEncrypted!, `${USER_ID}:pan`), "ABCDE1234F");
    assert.deepEqual(auditActions, ["SELLER_ONBOARDING_SUBMITTED"]);
  });

  it("rejects inactive city with 400 BadRequestException", async () => {
    const prisma = {
      city: { findUnique: async () => ({ id: JAIPUR_ID, isActive: false }) },
    } as unknown as PrismaService;
    const service = new SellersService(prisma, createEncryption(), {} as AuditLogService);

    await assert.rejects(
      () =>
        service.submitOnboarding(USER_ID, "CUSTOMER", {
          businessName: "Test Store",
          cityId: JAIPUR_ID,
          pan: "ABCDE1234F",
          pickupAddress: "Shop 14, Jaipur",
          pickupPincode: "302021",
          kycDocKeys: ["kyc/pan.webp"],
        }),
      BadRequestException,
    );
  });

  it("rejects duplicate onboarding when seller is APPROVED or PENDING with 409 ConflictException", async () => {
    const prisma = {
      city: { findUnique: async () => ({ id: JAIPUR_ID, isActive: true }) },
      seller: { findUnique: async () => ({ id: SELLER_ID, kycStatus: "APPROVED" }) },
    } as unknown as PrismaService;
    const service = new SellersService(prisma, createEncryption(), {} as AuditLogService);

    await assert.rejects(
      () =>
        service.submitOnboarding(USER_ID, "SELLER", {
          businessName: "Test Store",
          cityId: JAIPUR_ID,
          pan: "ABCDE1234F",
          pickupAddress: "Shop 14, Jaipur",
          pickupPincode: "302021",
          kycDocKeys: ["kyc/pan.webp"],
        }),
      ConflictException,
    );
  });

  it("reads and updates profile strictly scoped to authenticated userId", async () => {
    let capturedWhere: unknown;
    const baseSeller = {
      id: SELLER_ID,
      userId: USER_ID,
      businessName: "Old Name",
      slug: "old-name",
      cityId: JAIPUR_ID,
      gstin: null,
      panEncrypted: null,
      bankAccountEncrypted: null,
      bankIfsc: null,
      kycStatus: "APPROVED",
      kycRejectionReason: null,
      kycDocKeys: ["kyc/pan.webp"],
      commissionBps: 1000,
      pickupAddress: "Old Address",
      pickupPincode: "302021",
      isActive: true,
      approvedAt: new Date(),
      createdAt: new Date("2026-12-26T10:00:00.000Z"),
      updatedAt: new Date("2026-12-26T10:00:00.000Z"),
    };

    const prisma = {
      seller: {
        findUnique: async () => baseSeller,
        update: async ({ where, data }: { where: unknown; data: Record<string, unknown> }) => {
          capturedWhere = where;
          return { ...baseSeller, ...data };
        },
      },
    } as unknown as PrismaService;

    const service = new SellersService(prisma, createEncryption(), {} as AuditLogService);
    const updated = await service.updateProfile(USER_ID, { businessName: "New Store Name" });
    assert.deepEqual(capturedWhere, { userId: USER_ID });
    assert.equal(updated.businessName, "New Store Name");
  });
});

describe("SellerServiceAreasService", () => {
  it("upserts valid Jaipur PIN codes (302021, 302017) using BigInt deliveryFeePaise", async () => {
    const prisma = {
      seller: { findUnique: async () => ({ id: SELLER_ID, cityId: JAIPUR_ID }) },
      serviceablePincode: {
        findMany: async () => [
          {
            id: "p-1",
            pincode: "302021",
            cityId: JAIPUR_ID,
            areaName: "Vaishali Nagar",
            isServiceable: true,
          },
          {
            id: "p-2",
            pincode: "302017",
            cityId: JAIPUR_ID,
            areaName: "Malviya Nagar",
            isServiceable: true,
          },
        ],
      },
      sellerServiceArea: {
        upsert: async ({
          create,
        }: {
          create: { pincodeId: string; deliveryFeePaise: bigint };
        }) => ({
          id: `area-${create.pincodeId}`,
          deliveryFeePaise: create.deliveryFeePaise,
          freeDeliveryAbovePaise: null,
          deliverySpeed: "NEXT_DAY",
          isActive: true,
        }),
      },
    } as unknown as PrismaService;

    const auditRecords: Array<Record<string, unknown>> = [];
    const auditLog = {
      record: async (input: Record<string, unknown>) => {
        auditRecords.push(input);
      },
    } as unknown as AuditLogService;

    const service = new SellerServiceAreasService(prisma, auditLog);
    const areas = await service.upsertServiceAreas(USER_ID, {
      pincodes: ["302021", "302017"],
      deliveryFeePaise: 4000,
      deliverySpeed: "NEXT_DAY",
    });

    assert.equal(areas.length, 2);
    assert.equal(areas[0]?.deliveryFeePaise, 4000);
    assert.equal(areas[1]?.pincode, "302017");
    assert.equal(auditRecords.length, 1);
    assert.equal(auditRecords[0]?.action, "SELLER_SERVICE_AREAS_UPSERTED");
  });

  it("rejects non-Jaipur or unserviceable PIN codes with 400", async () => {
    const prisma = {
      seller: { findUnique: async () => ({ id: SELLER_ID, cityId: JAIPUR_ID }) },
      serviceablePincode: { findMany: async () => [] },
    } as unknown as PrismaService;
    const auditLog = { record: async () => undefined } as unknown as AuditLogService;

    const service = new SellerServiceAreasService(prisma, auditLog);
    await assert.rejects(
      () =>
        service.upsertServiceAreas(USER_ID, {
          pincodes: ["110001"],
          deliveryFeePaise: 4000,
          deliverySpeed: "NEXT_DAY",
        }),
      BadRequestException,
    );
  });

  it("blocks cross-seller DELETE /service-areas/:id with 403 ForbiddenException", async () => {
    const prisma = {
      seller: { findUnique: async () => ({ id: SELLER_ID, cityId: JAIPUR_ID }) },
      sellerServiceArea: {
        findUnique: async () => ({ id: "area-other", sellerId: OTHER_SELLER_ID }),
      },
    } as unknown as PrismaService;
    const auditLog = { record: async () => undefined } as unknown as AuditLogService;

    const service = new SellerServiceAreasService(prisma, auditLog);
    await assert.rejects(
      () => service.deleteServiceArea(USER_ID, "area-other"),
      ForbiddenException,
    );
  });
});
