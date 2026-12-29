import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { EncryptionService } from "../../common/crypto/encryption.service.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { EnvConfigService } from "../../config/env-config.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { AdminSellersService } from "./admin-sellers.service.js";
import { AdminKycUpdateSchema } from "./dto/admin.openapi.dto.js";

const TEST_KEY_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ADMIN_ID = "40000000-0000-4000-8000-000000000001";
const OWNER_ID = "40000000-0000-4000-8000-000000000002";
const SELLER_ID = "50000000-0000-4000-8000-000000000001";
const JAIPUR_ID = "10000000-0000-4000-8000-000000000001";

function makeSellerRow(encryption: EncryptionService, kycStatus = "PENDING", role = "CUSTOMER") {
  return {
    id: SELLER_ID,
    userId: OWNER_ID,
    businessName: "Jaipur Pet World",
    slug: "jaipur-pet-world",
    gstin: "08AAAFJ1234A1Z5",
    panEncrypted: encryption.encrypt("ABCDE1234F", `${OWNER_ID}:pan`),
    kycStatus,
    kycRejectionReason: null,
    kycDocKeys: ["kyc/pan.webp"],
    commissionBps: 1000,
    isActive: false,
    approvedAt: null,
    updatedAt: new Date("2026-12-26T10:00:00.000Z"),
    user: {
      id: OWNER_ID,
      email: "seller@petshelf.in",
      phone: "+919829000002",
      role,
      isActive: true,
    },
    city: { id: JAIPUR_ID, name: "Jaipur", state: "Rajasthan", slug: "jaipur" },
  };
}

describe("AdminSellersService", () => {
  const encryption = new EncryptionService({
    encryptionKeyHex: TEST_KEY_HEX,
  } as unknown as EnvConfigService);

  it("lists paginated sellers filtered by kycStatus=PENDING without leaking panEncrypted", async () => {
    let capturedWhere: unknown;
    const prisma = {
      seller: {
        findMany: async ({ where }: { where: unknown }) => {
          capturedWhere = where;
          return [makeSellerRow(encryption)];
        },
        count: async () => 1,
      },
    } as unknown as PrismaService;

    const service = new AdminSellersService(
      prisma,
      encryption,
      {} as AuditLogService,
      {} as QueueProducerService,
    );
    const res = await service.listSellers({ kycStatus: "PENDING", page: 1, limit: 20 });

    assert.deepEqual(capturedWhere, { kycStatus: "PENDING" });
    assert.equal(res.meta.total, 1);
    assert.equal(res.data[0]?.maskedPan, "ABCDE****F");
    assert.equal("panEncrypted" in (res.data[0] ?? {}), false);
  });

  it("approves seller, promotes CUSTOMER role to SELLER, writes audit log, and enqueues email", async () => {
    let promotedRole: string | undefined;
    const auditLogs: Array<{ action: string; entityId: string }> = [];
    const notifications: Array<{ template: string; recipient: string }> = [];

    const existing = makeSellerRow(encryption, "PENDING", "CUSTOMER");
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          seller: {
            findUnique: async () => existing,
            update: async ({ data }: { data: Record<string, unknown> }) => ({
              ...existing,
              ...data,
              user: { ...existing.user },
            }),
          },
          user: {
            update: async ({ data }: { data: { role: string } }) => {
              promotedRole = data.role;
            },
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string; entityId: string }) => {
        auditLogs.push(entry);
      },
    } as unknown as AuditLogService;

    const queueProducer = {
      enqueueNotification: async (payload: { template: string; recipient: string }) => {
        notifications.push(payload);
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const service = new AdminSellersService(prisma, encryption, auditLog, queueProducer);
    const res = await service.updateKyc(ADMIN_ID, SELLER_ID, { status: "APPROVED" });

    assert.equal(res.kycStatus, "APPROVED");
    assert.equal(promotedRole, "SELLER");
    assert.equal(auditLogs[0]?.action, "SELLER_KYC_UPDATED");
    assert.equal(notifications[0]?.template, "SELLER_KYC_APPROVED");
    assert.equal(notifications[0]?.recipient, "seller@petshelf.in");
  });

  it("rejects seller with reason, records audit log, enqueues SELLER_KYC_REJECTED, and validates reason required", async () => {
    const pipe = new ZodValidationPipe(AdminKycUpdateSchema);
    assert.throws(() => pipe.transform({ status: "REJECTED" }), BadRequestException);

    const notifications: Array<{ template: string; data?: Record<string, unknown> }> = [];
    const existing = makeSellerRow(encryption, "PENDING", "CUSTOMER");
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          seller: {
            findUnique: async () => existing,
            update: async ({ data }: { data: Record<string, unknown> }) => ({
              ...existing,
              ...data,
              user: { ...existing.user },
            }),
          },
        }),
    } as unknown as PrismaService;

    const auditLog = { record: async () => undefined } as unknown as AuditLogService;
    const queueProducer = {
      enqueueNotification: async (payload: {
        template: string;
        data?: Record<string, unknown>;
      }) => {
        notifications.push(payload);
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const service = new AdminSellersService(prisma, encryption, auditLog, queueProducer);
    const res = await service.updateKyc(ADMIN_ID, SELLER_ID, {
      status: "REJECTED",
      reason: "Blurry PAN scan",
    });

    assert.equal(res.kycStatus, "REJECTED");
    assert.equal(notifications[0]?.template, "SELLER_KYC_REJECTED");
    assert.equal(notifications[0]?.data?.reason, "Blurry PAN scan");
  });

  it("throws 409 ConflictException on no-op KYC status transition", async () => {
    const existing = makeSellerRow(encryption, "APPROVED", "SELLER");
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({ seller: { findUnique: async () => existing } }),
    } as unknown as PrismaService;

    const service = new AdminSellersService(
      prisma,
      encryption,
      {} as AuditLogService,
      {} as QueueProducerService,
    );
    await assert.rejects(
      () => service.updateKyc(ADMIN_ID, SELLER_ID, { status: "APPROVED" }),
      ConflictException,
    );
  });
});
