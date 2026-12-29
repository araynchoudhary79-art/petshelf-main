import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { UnauthorizedException } from "@nestjs/common";
import type { EnvConfigService } from "../../config/env-config.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { LedgerService } from "../ledger/ledger.service.js";
import { parseBullMqConnection } from "./jobs/payment-reconciliation.job.js";
import { PaymentsService } from "./payments.service.js";
import { bigIntPaiseToSafeNumber, type RazorpayGateway } from "./razorpay.gateway.js";

const WEBHOOK_SECRET = "test_rzp_webhook_secret_unit_123456";

function signBody(body: Buffer, secret = WEBHOOK_SECRET): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function createEnvMock(): EnvConfigService {
  return {
    razorpayKeyId: "rzp_test_unit",
    razorpayKeySecret: "rzp_secret_unit",
    razorpayWebhookSecret: WEBHOOK_SECRET,
    razorpayMode: "test",
  } as unknown as EnvConfigService;
}

describe("PaymentsService", () => {
  it("validates BigInt paise conversions safely", () => {
    assert.equal(bigIntPaiseToSafeNumber(149900n), 149900);
    assert.throws(() => bigIntPaiseToSafeNumber(0n));
    assert.throws(() => bigIntPaiseToSafeNumber(-500n));
    assert.throws(() => bigIntPaiseToSafeNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n));
  });

  it("parses BullMQ Redis connection URLs with maxRetriesPerRequest: null", () => {
    assert.deepEqual(parseBullMqConnection("redis://user:pass@localhost:6380/2"), {
      host: "localhost",
      port: 6380,
      username: "user",
      password: "pass",
      db: 2,
      maxRetriesPerRequest: null,
    });
    const tlsConn = parseBullMqConnection("rediss://cache.example.com");
    assert.deepEqual(tlsConn, {
      host: "cache.example.com",
      port: 6379,
      tls: {},
      maxRetriesPerRequest: null,
    });
  });

  it("verifies HMAC-SHA256 webhook signatures with length check", () => {
    const service = new PaymentsService(
      {} as PrismaService,
      createEnvMock(),
      new LedgerService(),
      {} as AuditLogService,
      {} as RazorpayGateway,
    );
    const rawBody = Buffer.from(JSON.stringify({ event: "payment.captured" }), "utf8");
    const validSig = signBody(rawBody);

    assert.equal(service.verifyWebhookSignature(rawBody, validSig), true);
    assert.equal(service.verifyWebhookSignature(rawBody, signBody(rawBody, "wrong")), false);
    assert.equal(service.verifyWebhookSignature(rawBody, "short"), false);
    assert.equal(service.verifyWebhookSignature(rawBody, undefined), false);
    assert.equal(service.verifyWebhookSignature(undefined, validSig), false);
  });

  it("rejects invalid webhook signatures with 401 before touching DB", async () => {
    let dbTouched = false;
    const prisma = {
      $transaction: async () => {
        dbTouched = true;
      },
    } as unknown as PrismaService;
    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      {} as AuditLogService,
      {} as RazorpayGateway,
    );
    const rawBody = Buffer.from("{}", "utf8");

    await assert.rejects(
      () => service.handleWebhook(rawBody, "bad-sig", "evt_1", {}),
      (err: unknown) => err instanceof UnauthorizedException,
    );
    assert.equal(dbTouched, false);
  });

  it("returns 200 duplicate no-op when webhook_events throws P2002", async () => {
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          webhookEvent: {
            create: async () => {
              throw { code: "P2002" };
            },
          },
        }),
    } as unknown as PrismaService;
    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      {} as AuditLogService,
      {} as RazorpayGateway,
    );
    const payload = {
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_1" } } },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), "utf8");

    const result = await service.handleWebhook(rawBody, signBody(rawBody), "evt_dup_1", payload);
    assert.deepEqual(result, {
      received: true,
      duplicate: true,
      eventType: "payment.captured",
      externalEventId: "evt_dup_1",
    });
  });

  it("processes payment.captured webhook, updates statuses, and writes balanced ledger entries", async () => {
    let orderStatusUpdated: string | undefined;
    let subOrderStatusUpdated: string | undefined;
    let paymentStatusUpdated: string | undefined;
    let webhookProcessed = false;
    let ledgerCallCount = 0;

    let ledgerEntries: Array<{ accountType: string; direction: string; amountPaise: bigint }> = [];
    const tx = {
      webhookEvent: {
        create: async () => ({ id: "wh-1" }),
        update: async () => {
          webhookProcessed = true;
        },
      },
      payment: {
        findUnique: async () => ({
          id: "pay-row-1",
          orderId: "ord-1",
          amountPaise: 154900n,
          providerOrderId: "order_rzp_1",
        }),
        update: async (args: { data: { status: string } }) => {
          paymentStatusUpdated = args.data.status;
        },
      },
      $queryRaw: async () => [{ id: "ord-1", status: "PENDING_PAYMENT" }],
      order: {
        findUnique: async () => ({
          id: "ord-1",
          status: "PENDING_PAYMENT",
          totalPaise: 154900n,
          subOrders: [
            {
              id: "sub-1",
              sellerId: "sel-1",
              subtotalPaise: 100000n,
              deliveryFeePaise: 4900n,
              commissionBps: 1200,
            },
            {
              id: "sub-2",
              sellerId: "sel-2",
              subtotalPaise: 50000n,
              deliveryFeePaise: 0n,
              commissionBps: 1000,
            },
          ],
        }),
        update: async (args: { data: { status: string } }) => {
          orderStatusUpdated = args.data.status;
        },
      },
      subOrder: {
        updateMany: async (args: { data: { status: string } }) => {
          subOrderStatusUpdated = args.data.status;
        },
      },
      ledgerEntry: {
        createMany: async (args: {
          data: Array<{ accountType: string; direction: string; amountPaise: bigint }>;
        }) => {
          ledgerCallCount++;
          ledgerEntries = args.data;
          return { count: args.data.length };
        },
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;
    const auditLogService = { record: async () => undefined } as unknown as AuditLogService;

    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      auditLogService,
      {} as RazorpayGateway,
    );

    const payload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_123",
            order_id: "order_rzp_1",
            amount: 154900,
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), "utf8");
    const res = await service.handleWebhook(rawBody, signBody(rawBody), "evt_cap_1", payload);

    assert.equal(res.received, true);
    assert.equal(res.duplicate, false);
    assert.equal(paymentStatusUpdated, "CAPTURED");
    assert.equal(orderStatusUpdated, "CONFIRMED");
    assert.equal(subOrderStatusUpdated, "CONFIRMED");
    assert.equal(ledgerCallCount, 1);
    assert.equal(webhookProcessed, true);
    const totalCommission = ledgerEntries
      .filter((e) => e.accountType === "PLATFORM_COMMISSION")
      .reduce((acc, e) => acc + e.amountPaise, 0n);
    assert.equal(totalCommission, 12000n + 5000n);
  });

  it("refuses to confirm payment.captured when captured amount mismatches expected amount", async () => {
    let confirmTouched = false;
    let recordedError: string | undefined;

    const tx = {
      webhookEvent: {
        create: async () => ({ id: "wh-mismatch" }),
        update: async (args: { data: { processingError?: string } }) => {
          recordedError = args.data.processingError;
        },
      },
      payment: {
        findUnique: async () => ({
          id: "pay-row-1",
          orderId: "ord-1",
          amountPaise: 150000n,
          providerOrderId: "order_rzp_1",
        }),
      },
      $queryRaw: async () => {
        confirmTouched = true;
        return [];
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      {} as RazorpayGateway,
    );

    const payload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_short",
            order_id: "order_rzp_1",
            amount: 100,
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), "utf8");
    const res = await service.handleWebhook(rawBody, signBody(rawBody), "evt_short_1", payload);

    assert.equal(res.received, true);
    assert.equal(confirmTouched, false);
    assert.ok(recordedError?.includes("does not match"));
  });

  it("cancels order and restores stock sorted by variantId on payment.failed", async () => {
    const incrementedIds: string[] = [];
    let orderTargetStatus: string | undefined;

    const tx = {
      webhookEvent: {
        create: async () => ({ id: "wh-fail" }),
        update: async () => undefined,
      },
      payment: {
        findUnique: async () => ({ id: "pay-1", orderId: "ord-1" }),
        update: async () => undefined,
      },
      $queryRaw: async () => [{ id: "ord-1", status: "PENDING_PAYMENT" }],
      subOrder: {
        findMany: async () => [
          {
            items: [
              { variantId: "var-z", quantity: 2 },
              { variantId: "var-a", quantity: 1 },
            ],
          },
        ],
        updateMany: async () => undefined,
      },
      productVariant: {
        update: async (args: { where: { id: string } }) => {
          incrementedIds.push(args.where.id);
        },
      },
      order: {
        update: async (args: { data: { status: string } }) => {
          orderTargetStatus = args.data.status;
        },
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      {} as RazorpayGateway,
    );

    const payload = {
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_fail_1",
            order_id: "order_rzp_fail",
            error_description: "Insufficient funds",
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), "utf8");
    const res = await service.handleWebhook(rawBody, signBody(rawBody), "evt_fail_1", payload);

    assert.equal(res.received, true);
    assert.equal(orderTargetStatus, "CANCELLED");
    assert.deepEqual(incrementedIds, ["var-a", "var-z"]);
  });

  it("handles refund.processed and unknown valid webhook events", async () => {
    let paymentStatus: string | undefined;
    let ledgerEntriesCount = 0;

    const tx = {
      webhookEvent: {
        create: async () => ({ id: "wh-ref" }),
        update: async () => undefined,
      },
      payment: {
        findUnique: async () => ({
          id: "pay-1",
          orderId: "ord-1",
          amountPaise: 100000n,
          order: {
            subOrders: [
              {
                id: "sub-1",
                sellerId: "sel-1",
                subtotalPaise: 100000n,
                deliveryFeePaise: 0n,
                commissionBps: 1200,
              },
            ],
          },
        }),
        update: async (args: { data: { status: string } }) => {
          paymentStatus = args.data.status;
        },
      },
      subOrder: {
        updateMany: async () => undefined,
      },
      ledgerEntry: {
        createMany: async (args: { data: unknown[] }) => {
          ledgerEntriesCount = args.data.length;
          return { count: ledgerEntriesCount };
        },
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;
    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      {} as RazorpayGateway,
    );

    const refundPayload = {
      event: "refund.processed",
      payload: {
        refund: {
          entity: {
            id: "rfnd_1",
            payment_id: "pay_rzp_1",
            amount: 100000,
          },
        },
      },
    };
    const refundBody = Buffer.from(JSON.stringify(refundPayload), "utf8");
    const refundRes = await service.handleWebhook(
      refundBody,
      signBody(refundBody),
      "evt_rfnd_1",
      refundPayload,
    );
    assert.equal(refundRes.received, true);
    assert.equal(paymentStatus, "REFUNDED");
    assert.equal(ledgerEntriesCount, 5);

    const unknownPayload = { event: "order.notification.custom" };
    const unknownBody = Buffer.from(JSON.stringify(unknownPayload), "utf8");
    const unknownRes = await service.handleWebhook(
      unknownBody,
      signBody(unknownBody),
      undefined,
      unknownPayload,
    );
    assert.equal(unknownRes.received, true);
    assert.equal(unknownRes.duplicate, false);
    assert.ok(unknownRes.externalEventId.startsWith("rzp:"));
  });

  it("reconciles >15m captured orders, expires >30m unpaid orders, and skips errored lookups", async () => {
    const orderStatuses = new Map<string, string>([
      ["ord-captured", "PENDING_PAYMENT"],
      ["ord-expired", "PENDING_PAYMENT"],
      ["ord-error", "PENDING_PAYMENT"],
    ]);

    const ordersList = [
      {
        id: "ord-captured",
        payments: [{ id: "pay-c", providerOrderId: "rzp_captured" }],
      },
      {
        id: "ord-expired",
        payments: [{ id: "pay-e", providerOrderId: "rzp_unpaid" }],
      },
      {
        id: "ord-error",
        payments: [{ id: "pay-x", providerOrderId: "rzp_boom" }],
      },
    ];

    let expireQueryIndex = 0;
    const prisma = {
      order: {
        findMany: async () => {
          expireQueryIndex++;
          if (expireQueryIndex === 1) {
            return ordersList;
          }
          // Step 2: orders still pending >30m (ord-captured already confirmed)
          return ordersList.filter((o) => orderStatuses.get(o.id) === "PENDING_PAYMENT");
        },
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
        let lockedOrderId = "";
        const tx = {
          $queryRaw: async (_strings: TemplateStringsArray, id: string) => {
            lockedOrderId = id;
            const status = orderStatuses.get(id);
            return status === "PENDING_PAYMENT" ? [{ id, status }] : [];
          },
          order: {
            findUnique: async () => ({
              id: lockedOrderId,
              status: orderStatuses.get(lockedOrderId),
              totalPaise: 50000n,
              subOrders: [
                {
                  id: "sub-1",
                  sellerId: "sel-1",
                  subtotalPaise: 50000n,
                  deliveryFeePaise: 0n,
                  commissionBps: 1000,
                },
              ],
            }),
            update: async (args: { where: { id: string }; data: { status: string } }) => {
              orderStatuses.set(args.where.id, args.data.status);
            },
          },
          subOrder: {
            findMany: async () => [],
            updateMany: async () => undefined,
          },
          payment: {
            update: async () => undefined,
            updateMany: async () => undefined,
          },
          ledgerEntry: {
            createMany: async () => ({ count: 1 }),
          },
        };
        return fn(tx);
      },
    } as unknown as PrismaService;

    const gateway: RazorpayGateway = {
      createOrder: async () => {
        throw new Error("unused");
      },
      fetchOrderPayments: async (rzpOrderId: string) => {
        if (rzpOrderId === "rzp_captured") {
          return [
            {
              id: "pay_live_1",
              orderId: rzpOrderId,
              amountPaise: 50000n,
              currency: "INR",
              status: "captured",
            },
          ];
        }
        if (rzpOrderId === "rzp_boom") {
          throw new Error("Razorpay 503");
        }
        return [];
      },
      createRefund: async () => {
        throw new Error("unused");
      },
    };

    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      gateway,
    );

    const summary = await service.reconcileAndExpirePendingOrders(new Date("2026-06-01T12:00:00Z"));
    assert.deepEqual(summary, {
      reconciledCapturedCount: 1,
      expiredCount: 1,
      reconciliationErrorCount: 1,
    });
    assert.equal(orderStatuses.get("ord-captured"), "CONFIRMED");
    assert.equal(orderStatuses.get("ord-expired"), "EXPIRED");
    assert.equal(orderStatuses.get("ord-error"), "PENDING_PAYMENT");
  });

  it("refundSubOrder blocks already-settled sub-orders with 409 and calls Razorpay outside DB locks", async () => {
    const callSeq: string[] = [];
    const settledPrisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => [{ id: "sub-1", status: "DELIVERED" }],
          subOrder: {
            findUnique: async () => ({
              id: "sub-1",
              orderId: "ord-1",
              sellerId: "sel-1",
              subOrderNumber: "SUB-1",
              status: "DELIVERED",
              subtotalPaise: 100000n,
              deliveryFeePaise: 4900n,
              commissionBps: 1000,
              order: {
                payments: [{ id: "pay-1", status: "CAPTURED", providerPaymentId: "pay_rzp_1" }],
              },
            }),
          },
          settlementItem: {
            findUnique: async () => ({ id: "si-1", settlementId: "stl-1" }),
          },
        }),
    } as unknown as PrismaService;
    const settledService = new PaymentsService(
      settledPrisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      {
        createOrder: async () => {
          throw new Error("unused");
        },
        fetchOrderPayments: async () => [],
        createRefund: async () => {
          throw new Error("must not call gateway when settled");
        },
      },
    );
    await assert.rejects(
      () =>
        settledService.refundSubOrder({
          subOrderId: "sub-1",
          actorId: "admin-1",
          actorRole: "ADMIN",
          reason: "Already settled check",
        }),
      (err: unknown) =>
        typeof err === "object" &&
        err !== null &&
        "response" in err &&
        (err as { response?: { code?: string } }).response?.code === "SUB_ORDER_ALREADY_SETTLED",
    );

    // Partial refund marks payment PARTIALLY_REFUNDED and avoids reversing full commission
    let updatedPaymentStatus: string | undefined;
    let recordedLedgerRows: Array<{ accountType: string; direction: string; amountPaise: bigint }> =
      [];
    const txObj = {
      $queryRaw: async () => [{ id: "sub-1", status: "DELIVERED" }],
      subOrder: {
        findUnique: async () => ({
          id: "sub-1",
          orderId: "ord-1",
          sellerId: "sel-1",
          subOrderNumber: "SUB-1",
          status: "DELIVERED",
          subtotalPaise: 100000n,
          deliveryFeePaise: 4900n,
          commissionBps: 1000,
          items: [],
          order: {
            user: { email: "buyer@test", phone: null },
            payments: [{ id: "pay-1", status: "CAPTURED", providerPaymentId: "pay_rzp_1" }],
            subOrders: [{ id: "sub-1", status: "DELIVERED" }],
          },
        }),
        update: async () => undefined,
      },
      settlementItem: { findUnique: async () => null },
      payment: {
        update: async (args: { data: { status: string } }) => {
          updatedPaymentStatus = args.data.status;
        },
      },
      ledgerEntry: {
        createMany: async (args: {
          data: Array<{ accountType: string; direction: string; amountPaise: bigint }>;
        }) => {
          recordedLedgerRows = args.data;
          return { count: args.data.length };
        },
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
        callSeq.push("tx:start");
        const res = await fn(txObj);
        callSeq.push("tx:end");
        return res;
      },
    } as unknown as PrismaService;
    const service = new PaymentsService(
      prisma,
      createEnvMock(),
      new LedgerService(),
      { record: async () => undefined } as unknown as AuditLogService,
      {
        createOrder: async () => {
          throw new Error("unused");
        },
        fetchOrderPayments: async () => [],
        createRefund: async (paymentId: string, amountPaise: bigint) => {
          callSeq.push("razorpay:refund");
          assert.equal(paymentId, "pay_rzp_1");
          assert.equal(amountPaise, 25000n);
          return {
            id: "rfnd_live_1",
            paymentId,
            amountPaise,
            currency: "INR",
            status: "processed",
          };
        },
      },
    );

    const outcome = await service.refundSubOrder({
      subOrderId: "sub-1",
      actorId: "admin-1",
      actorRole: "ADMIN",
      reason: "Partial goodwill refund",
      amountPaise: 25000n,
    });

    assert.deepEqual(callSeq, ["tx:start", "tx:end", "razorpay:refund", "tx:start", "tx:end"]);
    assert.equal(outcome.gatewayRefundId, "rfnd_live_1");
    assert.equal(outcome.paymentStatus, "PARTIALLY_REFUNDED");
    assert.equal(updatedPaymentStatus, "PARTIALLY_REFUNDED");
    assert.equal(recordedLedgerRows.length, 2); // ESCROW_HOLDING debit + REFUND_OUTFLOW credit only
    assert.equal(
      recordedLedgerRows.some((r) => r.accountType === "PLATFORM_COMMISSION"),
      false,
    );
  });
});
