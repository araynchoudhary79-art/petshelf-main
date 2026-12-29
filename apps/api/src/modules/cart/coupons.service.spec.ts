import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UnprocessableEntityException } from "@nestjs/common";
import type { Coupon } from "@prisma/client";
import type { PrismaService } from "../../infra/prisma.service.js";
import { CouponsService } from "./coupons.service.js";

function createService(coupons: Coupon[]): CouponsService {
  const prisma = {
    coupon: {
      findFirst: async (args: { where: { code: { equals: string } } }) =>
        coupons.find((c) => c.code.toUpperCase() === args.where.code.equals.toUpperCase()) ?? null,
    },
  } as unknown as PrismaService;
  return new CouponsService(prisma);
}

const baseCoupon: Coupon = {
  id: "c1",
  code: "SAVE10",
  discountType: "PERCENTAGE",
  discountValue: 1000n, // 10.00%
  maxDiscountPaise: 15000n,
  minOrderPaise: 50000n,
  expiresAt: new Date(Date.now() + 86_400_000),
  isActive: true,
  usageLimit: 10,
  usedCount: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("CouponsService", () => {
  it("computes percentage discount in BigInt bps capped by maxDiscountPaise", async () => {
    const service = createService([baseCoupon]);
    const uncapped = await service.validateAndCalculate("save10", 100000n);
    assert.equal(uncapped.discountPaise, 10000n);

    const capped = await service.validateAndCalculate("SAVE10", 500000n);
    assert.equal(capped.discountPaise, 15000n);
  });

  it("computes FLAT_PAISE discount capped by subtotal", async () => {
    const service = createService([
      {
        ...baseCoupon,
        code: "FLAT500",
        discountType: "FLAT_PAISE",
        discountValue: 50000n,
        maxDiscountPaise: null,
        minOrderPaise: 0n,
      },
    ]);
    assert.equal((await service.validateAndCalculate("FLAT500", 80000n)).discountPaise, 50000n);
    assert.equal((await service.validateAndCalculate("FLAT500", 30000n)).discountPaise, 30000n);
  });

  it("rejects invalid, expired, usage-capped, and min-order-unmet coupons with 422", async () => {
    const service = createService([
      baseCoupon,
      { ...baseCoupon, code: "OLD", expiresAt: new Date(Date.now() - 1000) },
      { ...baseCoupon, code: "USED", usageLimit: 1, usedCount: 1 },
    ]);

    await assert.rejects(
      () => service.validateAndCalculate("NOPE", 100000n),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );
    await assert.rejects(
      () => service.validateAndCalculate("OLD", 100000n),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );
    await assert.rejects(
      () => service.validateAndCalculate("USED", 100000n),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );
    await assert.rejects(
      () => service.validateAndCalculate("SAVE10", 49999n),
      (err: unknown) => err instanceof UnprocessableEntityException,
    );
  });
});
