import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import type { AuditLog, Prisma } from "@prisma/client";
import type { PrismaService } from "../../infra/prisma.service.js";
import { REDACTED_VALUE, redactMetadata } from "./audit-log.redact.js";
import { SYSTEM_ACTOR_ROLE } from "./audit-log.schemas.js";
import { AuditLogService } from "./audit-log.service.js";

function createMockPrisma() {
  const calls: Array<Prisma.AuditLogCreateArgs> = [];
  const mock = {
    auditLog: {
      create: async (args: Prisma.AuditLogCreateArgs): Promise<AuditLog> => {
        calls.push(args);
        return {
          id: "00000000-0000-4000-8000-000000000001",
          actorId: args.data.actorId ?? null,
          actorRole: args.data.actorRole,
          action: args.data.action,
          entityType: args.data.entityType,
          entityId: args.data.entityId,
          metadata: (args.data.metadata ?? {}) as Prisma.JsonValue,
          ipAddress: args.data.ipAddress ?? null,
          createdAt: new Date("2026-12-26T00:00:00.000Z"),
        };
      },
    },
  };
  return { prisma: mock as unknown as PrismaService, calls };
}

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("redactMetadata", () => {
  it("redacts sensitive keys deeply across nested objects and arrays", () => {
    const input: Record<string, unknown> = {
      status: "APPROVED",
      amountPaise: 149900n,
      password: "super-secret-password",
      headers: {
        Authorization: "Bearer eyJhbGciOi...",
        "Set-Cookie": "ps_refresh=abc",
        "x-api-key": "key_123",
        "x-request-id": "req-1",
      },
      payment: {
        card_number: "4111111111111111",
        cvv: "123",
        bankAccountEncrypted: "enc_blob",
        bank_ifsc: "HDFC0001234",
        provider_signature: "sig_abc",
      },
      items: [
        { sku: "DOG-1", accessToken: "tok_1" },
        { sku: "CAT-2", secret_note: "top-secret", safe: true },
      ],
    };

    const result = redactMetadata(input);

    assert.equal(result.status, "APPROVED");
    assert.equal(result.amountPaise, "149900");
    assert.equal(result.password, REDACTED_VALUE);

    const headers = result.headers as Record<string, unknown>;
    assert.equal(headers.Authorization, REDACTED_VALUE);
    assert.equal(headers["Set-Cookie"], REDACTED_VALUE);
    assert.equal(headers["x-api-key"], REDACTED_VALUE);
    assert.equal(headers["x-request-id"], "req-1");

    const payment = result.payment as Record<string, unknown>;
    assert.equal(payment.card_number, REDACTED_VALUE);
    assert.equal(payment.cvv, REDACTED_VALUE);
    assert.equal(payment.bankAccountEncrypted, REDACTED_VALUE);
    assert.equal(payment.bank_ifsc, REDACTED_VALUE);
    assert.equal(payment.provider_signature, REDACTED_VALUE);

    const items = result.items as Array<Record<string, unknown>>;
    assert.equal(items[0]?.sku, "DOG-1");
    assert.equal(items[0]?.accessToken, REDACTED_VALUE);
    assert.equal(items[1]?.sku, "CAT-2");
    assert.equal(items[1]?.secret_note, REDACTED_VALUE);
    assert.equal(items[1]?.safe, true);
  });

  it("does not redact harmless keys like pincode, company, companion, or panel", () => {
    const result = redactMetadata({
      pincode: "302017",
      company: "PetShelf India",
      companion: "dog",
      panel: "admin",
      brandName: "Royal Canin",
      opinion: "great",
    });

    assert.equal(result.pincode, "302017");
    assert.equal(result.company, "PetShelf India");
    assert.equal(result.companion, "dog");
    assert.equal(result.panel, "admin");
    assert.equal(result.brandName, "Royal Canin");
    assert.equal(result.opinion, "great");
  });

  it("handles circular references without throwing", () => {
    const obj: Record<string, unknown> = { ok: true };
    obj.self = obj;
    const result = redactMetadata(obj);
    assert.equal(result.ok, true);
    assert.equal(result.self, "[CIRCULAR]");
  });
});

describe("AuditLogService", () => {
  it("records a valid human actor audit entry with redacted metadata", async () => {
    const { prisma, calls } = createMockPrisma();
    const service = new AuditLogService(prisma);

    const row = await service.record({
      actorId: VALID_UUID,
      actorRole: "ADMIN",
      action: "SELLER_KYC_APPROVED",
      entityType: "Seller",
      entityId: "seller-42",
      metadata: { reason: "verified", refresh_token: "should-not-leak" },
      ipAddress: "127.0.0.1",
    });

    assert.equal(calls.length, 1);
    assert.equal(row.actorId, VALID_UUID);
    assert.equal(row.actorRole, "ADMIN");
    assert.deepEqual(row.metadata, { reason: "verified", refresh_token: REDACTED_VALUE });
    assert.equal(row.ipAddress, "127.0.0.1");
  });

  it("records SYSTEM actions with null actorId and null ipAddress by default", async () => {
    const { prisma, calls } = createMockPrisma();
    const service = new AuditLogService(prisma);

    const row = await service.record({
      actorRole: SYSTEM_ACTOR_ROLE,
      action: "ORDER_EXPIRED",
      entityType: "Order",
      entityId: "order-99",
    });

    assert.equal(calls.length, 1);
    assert.equal(row.actorId, null);
    assert.equal(row.actorRole, "SYSTEM");
    assert.equal(row.ipAddress, null);
    assert.deepEqual(row.metadata, {});
  });

  it("rejects invalid inputs (missing human actorId, SYSTEM with actorId, empty action)", async () => {
    const { prisma } = createMockPrisma();
    const service = new AuditLogService(prisma);

    await assert.rejects(
      () =>
        service.record({
          actorRole: "ADMIN",
          action: "DELETE_SOMETHING",
          entityType: "Product",
          entityId: "prod-1",
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.record({
          actorId: VALID_UUID,
          actorRole: "SYSTEM",
          action: "ORDER_EXPIRED",
          entityType: "Order",
          entityId: "order-1",
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.record({
          actorId: VALID_UUID,
          actorRole: "SELLER",
          action: "   ",
          entityType: "Product",
          entityId: "prod-1",
        }),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it("uses the provided Prisma transaction client instead of root PrismaService", async () => {
    const root = createMockPrisma();
    const tx = createMockPrisma();
    const service = new AuditLogService(root.prisma);

    await service.record(
      {
        actorRole: "SYSTEM",
        action: "LEDGER_POSTED",
        entityType: "Order",
        entityId: "ord-1",
      },
      tx.prisma as unknown as Prisma.TransactionClient,
    );

    assert.equal(root.calls.length, 0);
    assert.equal(tx.calls.length, 1);
  });

  it("propagates database errors without swallowing them", async () => {
    const failingPrisma = {
      auditLog: {
        create: async () => {
          throw new Error("DB write failed");
        },
      },
    } as unknown as PrismaService;
    const service = new AuditLogService(failingPrisma);

    await assert.rejects(
      () =>
        service.record({
          actorRole: "SYSTEM",
          action: "TEST_FAILURE",
          entityType: "Order",
          entityId: "ord-err",
        }),
      /DB write failed/,
    );
  });

  it("does not expose update, delete, upsert, or truncate methods", () => {
    const { prisma } = createMockPrisma();
    const service = new AuditLogService(prisma) as unknown as Record<string, unknown>;
    assert.equal(typeof service.record, "function");
    assert.equal(service.update, undefined);
    assert.equal(service.delete, undefined);
    assert.equal(service.deleteMany, undefined);
    assert.equal(service.upsert, undefined);
    assert.equal(service.truncate, undefined);
  });
});
