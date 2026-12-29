import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { LedgerService } from "../ledger/ledger.service.js";
import { SettlementsService } from "./settlements.service.js";

describe("SettlementsService", () => {
  it("groups eligible sub-orders by seller using pure BigInt commission-on-subtotal math", async () => {
    const createdSettlements: Array<Record<string, unknown>> = [];
    const createdItems: Array<Record<string, unknown>> = [];
    const ledgerBatches: Array<
      Array<{ accountType: string; direction: string; amountPaise: bigint }>
    > = [];
    const auditActions: string[] = [];

    const now = new Date("2026-06-15T20:30:00.000Z");
    const deliveredA1 = new Date("2026-06-05T10:00:00.000Z");
    const deliveredA2 = new Date("2026-06-07T10:00:00.000Z");
    const deliveredB1 = new Date("2026-06-06T10:00:00.000Z");

    const rows = [
      {
        id: "so-a1",
        order_id: "ord-1",
        seller_id: "sel-a",
        subtotal_paise: 100001n,
        delivery_fee_paise: 4900n,
        commission_bps: 1233,
        effective_delivered_at: deliveredA1,
      },
      {
        id: "so-a2",
        order_id: "ord-2",
        seller_id: "sel-a",
        subtotal_paise: 50000n,
        delivery_fee_paise: 0n,
        commission_bps: 1200,
        effective_delivered_at: deliveredA2,
      },
      {
        id: "so-b1",
        order_id: "ord-1",
        seller_id: "sel-b",
        subtotal_paise: 80000n,
        delivery_fee_paise: 9900n,
        commission_bps: 1500,
        effective_delivered_at: deliveredB1,
      },
    ];

    let settlementSeq = 0;
    const tx = {
      $queryRaw: async () => rows,
      settlement: {
        create: async (args: { data: Record<string, unknown> }) => {
          settlementSeq++;
          const rec = { id: `stl-${settlementSeq}`, ...args.data };
          createdSettlements.push(rec);
          return rec;
        },
      },
      settlementItem: {
        createMany: async (args: { data: Array<Record<string, unknown>> }) => {
          createdItems.push(...args.data);
          return { count: args.data.length };
        },
      },
      ledgerEntry: {
        createMany: async (args: {
          data: Array<{ accountType: string; direction: string; amountPaise: bigint }>;
        }) => {
          ledgerBatches.push(args.data);
          return { count: args.data.length };
        },
      },
    };
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;
    const auditLogService = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const service = new SettlementsService(prisma, new LedgerService(), auditLogService);
    const summary = await service.calculateWeeklySettlements(now, 7);

    // Seller A:
    //   so-a1: gross=104901, comm=floor(100001*1233/10000)=12330, net=92571
    //   so-a2: gross=50000,  comm=6000,                           net=44000
    //   total: gross=154901, comm=18330, net=136571
    // Seller B:
    //   so-b1: gross=89900,  comm=12000,                          net=77900
    assert.equal(summary.settlementsCreated, 2);
    assert.equal(summary.subOrdersSettled, 3);
    assert.equal(summary.totalGrossPaise, 244801n);
    assert.equal(summary.totalCommissionPaise, 30330n);
    assert.equal(summary.totalNetPayablePaise, 214471n);
    assert.equal(
      summary.totalCommissionPaise + summary.totalNetPayablePaise,
      summary.totalGrossPaise,
    );

    assert.equal(createdSettlements.length, 2);
    assert.equal(createdSettlements[0]?.sellerId, "sel-a");
    assert.equal(createdSettlements[0]?.grossPaise, 154901n);
    assert.equal(createdSettlements[0]?.commissionPaise, 18330n);
    assert.equal(createdSettlements[0]?.netPayablePaise, 136571n);
    assert.equal(createdSettlements[1]?.sellerId, "sel-b");
    assert.equal(createdSettlements[1]?.netPayablePaise, 77900n);

    assert.equal(createdItems.length, 3);
    assert.equal(ledgerBatches.length, 2);
    for (const batch of ledgerBatches) {
      const debits = batch
        .filter((e) => e.direction === "DEBIT")
        .reduce((acc, e) => acc + e.amountPaise, 0n);
      const credits = batch
        .filter((e) => e.direction === "CREDIT")
        .reduce((acc, e) => acc + e.amountPaise, 0n);
      assert.equal(debits, credits);
    }
    assert.deepEqual(auditActions, ["SETTLEMENT_CREATED", "SETTLEMENT_CREATED"]);
  });

  it("returns zeros when no eligible sub-orders exist (idempotent empty run)", async () => {
    const prisma = {
      $transaction: async <T>(fn: (t: unknown) => Promise<T>) => fn({ $queryRaw: async () => [] }),
    } as unknown as PrismaService;
    const service = new SettlementsService(prisma, new LedgerService(), {} as AuditLogService);

    const summary = await service.calculateWeeklySettlements(new Date("2026-06-15T20:30:00Z"), 7);
    assert.deepEqual(summary, {
      settlementsCreated: 0,
      subOrdersSettled: 0,
      totalGrossPaise: 0n,
      totalCommissionPaise: 0n,
      totalNetPayablePaise: 0n,
      settlementIds: [],
    });
  });

  it("rejects negative or non-integer returnWindowDays", async () => {
    const service = new SettlementsService(
      {} as PrismaService,
      new LedgerService(),
      {} as AuditLogService,
    );
    await assert.rejects(() => service.calculateWeeklySettlements(new Date(), -1));
    await assert.rejects(() => service.calculateWeeklySettlements(new Date(), 3.5));
  });
});
