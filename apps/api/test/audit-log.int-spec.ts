import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let auditLogService: AuditLogService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  auditLogService = new AuditLogService(prisma as unknown as PrismaService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("AuditLogService immutability (0002_audit_logs_immutable)", () => {
  it("inserts an audit log row with redacted metadata and server-generated created_at", async () => {
    const actorId = randomUUID();
    const created = await auditLogService.record({
      actorId,
      actorRole: "ADMIN",
      action: "SELLER_KYC_APPROVED",
      entityType: "Seller",
      entityId: "seller-int-1",
      metadata: { note: "approved", password: "secret" },
      ipAddress: "127.0.0.1",
    });

    assert.ok(created.id);
    assert.ok(created.createdAt instanceof Date);
    assert.deepEqual(created.metadata, { note: "approved", password: "[REDACTED]" });
  });

  it("blocks UPDATE, DELETE, and TRUNCATE on audit_logs at the PostgreSQL layer", async () => {
    const created = await auditLogService.record({
      actorRole: "SYSTEM",
      action: "IMMUTABILITY_TEST",
      entityType: "System",
      entityId: randomUUID(),
    });

    await assert.rejects(
      () =>
        prisma.$executeRaw`UPDATE "audit_logs" SET "action" = 'TAMPERED' WHERE "id" = ${created.id}::uuid`,
      /append-only|55000/,
    );

    await assert.rejects(
      () => prisma.$executeRaw`DELETE FROM "audit_logs" WHERE "id" = ${created.id}::uuid`,
      /append-only|55000/,
    );

    await assert.rejects(
      () => prisma.$executeRaw`TRUNCATE TABLE "audit_logs"`,
      /append-only|55000/,
    );
  });

  it("rolls back audit row when enclosing Prisma transaction fails", async () => {
    const entityId = `tx-rollback-${randomUUID()}`;

    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await auditLogService.record(
            {
              actorRole: "SYSTEM",
              action: "TX_ROLLBACK_TEST",
              entityType: "Order",
              entityId,
            },
            tx,
          );
          throw new Error("Simulated business mutation failure");
        }),
      /Simulated business mutation failure/,
    );

    const found = await prisma.auditLog.findFirst({ where: { entityId } });
    assert.equal(found, null);
  });
});
