import { Injectable, UnprocessableEntityException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";

export interface ValidatedCouponResult {
  couponId: string;
  code: string;
  discountPaise: bigint;
}

/**
 * Validates coupons and calculates integer-paise discounts using BigInt math only.
 * For `PERCENTAGE`, `discountValue` is stored in basis points (e.g., 1000 = 10.00%).
 * For `FLAT_PAISE`, `discountValue` is stored in integer paise.
 */
@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async validateAndCalculate(
    rawCode: string,
    subtotalPaise: bigint,
    db?: Prisma.TransactionClient,
  ): Promise<ValidatedCouponResult> {
    const code = rawCode.trim().toUpperCase();
    const client = db ?? this.prisma;

    const coupon = await client.coupon.findFirst({
      where: {
        code: { equals: code, mode: "insensitive" },
      },
    });

    if (!coupon || !coupon.isActive) {
      throw new UnprocessableEntityException({
        code: "COUPON_INVALID",
        message: `Coupon "${code}" is invalid or inactive`,
      });
    }

    const now = new Date();
    if (coupon.expiresAt && coupon.expiresAt.getTime() <= now.getTime()) {
      throw new UnprocessableEntityException({
        code: "COUPON_EXPIRED",
        message: `Coupon "${coupon.code}" has expired`,
      });
    }

    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      throw new UnprocessableEntityException({
        code: "COUPON_INVALID",
        message: `Coupon "${coupon.code}" usage limit has been reached`,
      });
    }

    if (subtotalPaise < coupon.minOrderPaise) {
      throw new UnprocessableEntityException({
        code: "COUPON_MIN_ORDER_NOT_MET",
        message: `Minimum order amount of ${coupon.minOrderPaise.toString()} paise is required for coupon "${coupon.code}"`,
      });
    }

    let discountPaise: bigint;
    if (coupon.discountType === "FLAT_PAISE") {
      discountPaise = coupon.discountValue;
    } else {
      // PERCENTAGE stored in basis points (10000 bps = 100%)
      discountPaise = (subtotalPaise * coupon.discountValue) / 10000n;
      if (coupon.maxDiscountPaise !== null && discountPaise > coupon.maxDiscountPaise) {
        discountPaise = coupon.maxDiscountPaise;
      }
    }

    if (discountPaise > subtotalPaise) {
      discountPaise = subtotalPaise;
    }
    if (discountPaise < 0n) {
      discountPaise = 0n;
    }

    return {
      couponId: coupon.id,
      code: coupon.code,
      discountPaise,
    };
  }
}
