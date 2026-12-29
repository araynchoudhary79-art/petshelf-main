import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { assertValidSellerTransition, getAllowedNextStatuses } from "./sub-order-state-machine.js";

describe("SubOrder State Machine", () => {
  it("allows valid seller fulfillment transitions", () => {
    assert.deepEqual(getAllowedNextStatuses("CONFIRMED"), ["PACKED", "CANCELLED"]);
    assert.doesNotThrow(() => assertValidSellerTransition("CONFIRMED", "PACKED"));
    assert.doesNotThrow(() =>
      assertValidSellerTransition("PACKED", "SHIPPED", {
        courierName: "Delhivery",
        trackingNumber: "AWB123456",
      }),
    );
    assert.doesNotThrow(() => assertValidSellerTransition("SHIPPED", "DELIVERED"));
    assert.doesNotThrow(() =>
      assertValidSellerTransition("CONFIRMED", "CANCELLED", { cancellationReason: "Out of stock" }),
    );
    assert.doesNotThrow(() =>
      assertValidSellerTransition("PACKED", "CANCELLED", { cancellationReason: "Damaged box" }),
    );
  });

  it("rejects invalid transitions, missing shipping/cancel fields, and no-op transitions", () => {
    assert.throws(
      () => assertValidSellerTransition("PENDING_PAYMENT", "PACKED"),
      BadRequestException,
    );
    assert.throws(() => assertValidSellerTransition("CONFIRMED", "DELIVERED"), BadRequestException);
    assert.throws(() => assertValidSellerTransition("DELIVERED", "CANCELLED"), BadRequestException);
    assert.throws(() => assertValidSellerTransition("CANCELLED", "PACKED"), BadRequestException);
    assert.throws(() => assertValidSellerTransition("PACKED", "SHIPPED"), BadRequestException);
    assert.throws(() => assertValidSellerTransition("CONFIRMED", "CANCELLED"), BadRequestException);
    assert.throws(() => assertValidSellerTransition("PACKED", "PACKED"), ConflictException);
  });
});
