import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { escapeCsvCell, SellerEarningsService } from "./seller-earnings.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";

describe("SellerEarningsService", () => {
  it("neutralizes CSV formula injection prefixes and escapes quotes", () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell("+1234"), `"'+1234"`);
    assert.equal(escapeCsvCell("-1234"), `"'-1234"`);
    assert.equal(escapeCsvCell("@SUM(A1)"), `"'@SUM(A1)"`);
    assert.equal(escapeCsvCell("PS-2026-001"), `"PS-2026-001"`);
    assert.equal(escapeCsvCell(null), `""`);
  });

  it("aggregates exact BigInt paise earnings totals and excludes cancelled orders from gross sales", async () => {
    const capturedWheres: Array<Record<string, unknown>> = [];
    const now = new Date("2026-03-10T10:00:00.000Z");

    const prisma = {
      seller: {
        findUnique: async () => ({ id: "seller-1", kycStatus: "APPROVED", isActive: true }),
      },
      subOrder: {
        findMany: async (args: {
          where: Record<string, unknown>;
          select?: Record<string, boolean>;
        }) => {
          capturedWheres.push(args.where);
          if (args.select?.subOrderNumber) {
            return [
              {
                id: "so-1",
                subOrderNumber: "PS-SUB-001",
                status: "DELIVERED",
                subtotalPaise: 100000n,
                commissionPaise: 10000n,
                sellerNetPaise: 90000n,
                createdAt: now,
                deliveredAt: now,
              },
            ];
          }
          return [
            {
              status: "DELIVERED",
              subtotalPaise: 100000n,
              deliveryFeePaise: 4900n,
              commissionBps: 1000,
            },
            {
              status: "REFUNDED",
              subtotalPaise: 25000n,
              deliveryFeePaise: 2500n,
              commissionBps: 1000,
            },
            {
              status: "CANCELLED",
              subtotalPaise: 50000n,
              deliveryFeePaise: 0n,
              commissionBps: 1000,
            },
          ];
        },
        count: async () => 1,
      },
      settlement: {
        findMany: async () => [
          {
            id: "st-1",
            grossPaise: 100000n,
            commissionPaise: 10000n,
            netPayablePaise: 90000n,
            status: "PAID",
            periodStart: new Date("2026-03-01T00:00:00.000Z"),
            periodEnd: new Date("2026-03-07T00:00:00.000Z"),
          },
          {
            id: "st-2",
            grossPaise: 40000n,
            commissionPaise: 4000n,
            netPayablePaise: 36000n,
            status: "PENDING",
            periodStart: new Date("2026-03-08T00:00:00.000Z"),
            periodEnd: new Date("2026-03-14T00:00:00.000Z"),
          },
        ],
      },
    } as unknown as PrismaService;

    const service = new SellerEarningsService(prisma);
    const res = await service.getEarnings("user-1", {
      page: 1,
      limit: 20,
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-31T23:59:59.000Z",
    });

    // Matches SettlementsService / LedgerService:
    //   DELIVERED: gross=100000+4900=104900, comm=10000, net=90000+4900=94900
    //   REFUNDED:  25000+2500=27500
    assert.deepEqual(res.totals, {
      grossSalesPaise: 104900,
      totalCommissionPaise: 10000,
      netEarningsPaise: 94900,
      refundedPaise: 27500,
      pendingSettlementPaise: 36000,
      settledPaise: 90000,
    });
    assert.equal(res.meta.total, 1);
    assert.equal(res.meta.totalPages, 1);
    assert.equal(capturedWheres[0]?.sellerId, "seller-1");
    assert.ok(capturedWheres[0]?.createdAt);
  });

  it("exports RFC 4180 CSV with CRLF line endings and sanitized cells", async () => {
    const prisma = {
      seller: {
        findUnique: async () => ({ id: "seller-1", kycStatus: "APPROVED", isActive: true }),
      },
      subOrder: {
        findMany: async () => [
          {
            subOrderNumber: "=HYPERLINK(1)",
            createdAt: new Date("2026-03-10T10:00:00.000Z"),
            status: "DELIVERED",
            subtotalPaise: 125050n,
            commissionPaise: 12505n,
            sellerNetPaise: 112545n,
            deliveredAt: new Date("2026-03-11T10:00:00.000Z"),
          },
        ],
      },
    } as unknown as PrismaService;

    const service = new SellerEarningsService(prisma);
    const exported = await service.exportPayoutsCsv("user-1", {});

    assert.match(exported.filename, /^petshelf-payouts-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = exported.csv.split("\r\n");
    assert.equal(lines.length, 2);
    assert.match(lines[0] ?? "", /^SubOrderNumber,OrderDate,Status,/);
    assert.match(lines[1] ?? "", /^"'=HYPERLINK\(1\)"/);
    assert.match(lines[1] ?? "", /"1250\.50"/);
  });

  it("rejects unapproved sellers with ForbiddenException", async () => {
    const prisma = {
      seller: {
        findUnique: async () => ({ id: "seller-1", kycStatus: "PENDING", isActive: true }),
      },
    } as unknown as PrismaService;

    const service = new SellerEarningsService(prisma);
    await assert.rejects(
      () => service.getEarnings("user-1", { page: 1, limit: 20 }),
      ForbiddenException,
    );
  });
});
