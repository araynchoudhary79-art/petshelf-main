import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateCommissionPaise,
  formatPaise,
  indianPhoneSchema,
  pincodeSchema,
  rupeesToPaise,
} from "./index.js";

describe("currency helpers", () => {
  it("formats paise in Indian numbering without decimals by default", () => {
    assert.equal(formatPaise(149900), "₹1,499");
  });

  it("formats paise in Indian numbering with decimals when requested", () => {
    assert.equal(formatPaise(12500050, { showDecimals: true }), "₹1,25,000.50");
  });

  it("converts rupees to paise with safe rounding", () => {
    assert.equal(rupeesToPaise(19.99), 1999n);
    assert.equal(rupeesToPaise(1499), 149900n);
  });

  it("calculates exact integer commission and seller net paise", () => {
    const result = calculateCommissionPaise(100000n, 1200);
    assert.equal(result.commissionPaise, 12000n);
    assert.equal(result.sellerNetPaise, 88000n);
    assert.equal(result.commissionPaise + result.sellerNetPaise, 100000n);
    assert.throws(() => calculateCommissionPaise(-1n, 1200));
    assert.throws(() => calculateCommissionPaise(100000n, 12.5));
    assert.throws(() => calculateCommissionPaise(100000n, 10001));
    assert.throws(() => calculateCommissionPaise(100000n, -1));
  });
});

describe("Indian validation schemas", () => {
  it("validates 6-digit Indian pincodes", () => {
    assert.equal(pincodeSchema.safeParse("302017").success, true);
    assert.equal(pincodeSchema.safeParse("002017").success, false);
    assert.equal(pincodeSchema.safeParse("30201").success, false);
  });

  it("validates 10-digit Indian mobile numbers", () => {
    assert.equal(indianPhoneSchema.safeParse("9876543210").success, true);
    assert.equal(indianPhoneSchema.safeParse("5876543210").success, false);
    assert.equal(indianPhoneSchema.safeParse("987654321").success, false);
  });
});
