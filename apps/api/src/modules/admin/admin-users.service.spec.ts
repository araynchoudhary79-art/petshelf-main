import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import { AdminUserStatusUpdateSchema } from "./dto/admin.openapi.dto.js";

const ADMIN_ID = "40000000-0000-4000-8000-000000000001";
const TARGET_ID = "40000000-0000-4000-8000-000000000002";
const SELLER_ID = "50000000-0000-4000-8000-000000000001";

describe("AdminUsersService", () => {
  it("suspends an active seller user, revokes refresh tokens, deactivates seller, and writes audit log", async () => {
    let revokedWhere: unknown;
    let sellerUpdateData: unknown;
    const auditActions: string[] = [];

    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          user: {
            findUnique: async () => ({
              id: TARGET_ID,
              isActive: true,
              seller: { id: SELLER_ID, kycStatus: "APPROVED" },
            }),
            update: async () => undefined,
          },
          refreshToken: {
            updateMany: async ({ where }: { where: unknown }) => {
              revokedWhere = where;
              return { count: 3 };
            },
          },
          seller: {
            update: async ({ data }: { data: unknown }) => {
              sellerUpdateData = data;
            },
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const service = new AdminUsersService(prisma, auditLog);
    const res = await service.updateUserStatus(ADMIN_ID, TARGET_ID, {
      isActive: false,
      reason: "Policy violation",
    });

    assert.deepEqual(res, {
      id: TARGET_ID,
      isActive: false,
      revokedTokensCount: 3,
      sellerDeactivated: true,
    });
    assert.deepEqual(revokedWhere, { userId: TARGET_ID, revokedAt: null });
    assert.deepEqual(sellerUpdateData, {
      isActive: false,
      kycStatus: "SUSPENDED",
      kycRejectionReason: "Policy violation",
    });
    assert.deepEqual(auditActions, ["USER_SUSPENDED"]);
  });

  it("reactivates a suspended user and writes USER_ACTIVATED audit log", async () => {
    const auditActions: string[] = [];
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          user: {
            findUnique: async () => ({ id: TARGET_ID, isActive: false, seller: null }),
            update: async () => undefined,
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const service = new AdminUsersService(prisma, auditLog);
    const res = await service.updateUserStatus(ADMIN_ID, TARGET_ID, { isActive: true });

    assert.deepEqual(res, {
      id: TARGET_ID,
      isActive: true,
      revokedTokensCount: 0,
      sellerDeactivated: false,
    });
    assert.deepEqual(auditActions, ["USER_ACTIVATED"]);
  });

  it("rejects self-suspension (400), missing reason (400), missing user (404), and no-op (409)", async () => {
    const pipe = new ZodValidationPipe(AdminUserStatusUpdateSchema);
    assert.throws(() => pipe.transform({ isActive: false }), BadRequestException);

    const service = new AdminUsersService(
      {
        $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
          fn({ user: { findUnique: async () => null } }),
      } as unknown as PrismaService,
      { record: async () => undefined } as unknown as AuditLogService,
    );

    await assert.rejects(
      () => service.updateUserStatus(ADMIN_ID, ADMIN_ID, { isActive: false, reason: "Oops" }),
      BadRequestException,
    );
    await assert.rejects(
      () => service.updateUserStatus(ADMIN_ID, TARGET_ID, { isActive: false, reason: "Spam" }),
      NotFoundException,
    );

    const noopService = new AdminUsersService(
      {
        $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
          fn({
            user: { findUnique: async () => ({ id: TARGET_ID, isActive: true, seller: null }) },
          }),
      } as unknown as PrismaService,
      { record: async () => undefined } as unknown as AuditLogService,
    );
    await assert.rejects(
      () => noopService.updateUserStatus(ADMIN_ID, TARGET_ID, { isActive: true }),
      ConflictException,
    );
  });
});
