import { z } from "zod";

export function paiseToRupees(paise: bigint | number): number {
  return Number(paise) / 100;
}

export function rupeesToPaise(rupees: number): bigint {
  return BigInt(Math.round(rupees * 100));
}

export function formatPaise(paise: bigint | number, options?: { showDecimals?: boolean }): string {
  const rupees = paiseToRupees(paise);
  const showDecimals = options?.showDecimals ?? false;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

export function calculateCommissionPaise(
  subtotalPaise: bigint,
  commissionBps: number,
): { commissionPaise: bigint; sellerNetPaise: bigint } {
  if (subtotalPaise < 0n) {
    throw new Error("subtotalPaise must be non-negative");
  }
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) {
    throw new Error("commissionBps must be an integer between 0 and 10000");
  }
  const bps = BigInt(commissionBps);
  const commissionPaise = (subtotalPaise * bps) / 10000n;
  const sellerNetPaise = subtotalPaise - commissionPaise;
  return { commissionPaise, sellerNetPaise };
}

export const paiseSchema = z
  .union([z.bigint(), z.number().int(), z.string().regex(/^\d+$/)])
  .transform((val) => BigInt(val))
  .refine((val) => val >= 0n, { message: "Amount in paise must be non-negative" });
