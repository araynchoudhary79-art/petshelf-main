import { describe, expect, it } from "vitest";
import { computeSellerReadiness } from "./seller-readiness";

describe("computeSellerReadiness", () => {
  it("returns NOT_STARTED and 0/4 completed when settings are null", () => {
    const summary = computeSellerReadiness(null);
    expect(summary.kycState).toBe("NOT_STARTED");
    expect(summary.completedCount).toBe(0);
    expect(summary.isStoreReady).toBe(false);
  });

  it("marks store ready only when KYC, profile, Jaipur PIN, and cutoff are all complete", () => {
    const ready = computeSellerReadiness({
      profile: {
        displayName: "PinkCity Paws",
        bio: "Pet supplies",
        phone: "9829012345",
        pickupAddress: "Shop 12, MI Road, Jaipur",
        sameDayCutoff: "14:00",
        isActive: true,
        kycStatus: "APPROVED",
      },
      servicePins: [{ pinCode: "302001", isActive: true }],
    });
    expect(ready.completedCount).toBe(4);
    expect(ready.isStoreReady).toBe(true);

    const missingPins = computeSellerReadiness({
      profile: {
        displayName: "PinkCity Paws",
        bio: "",
        phone: "9829012345",
        pickupAddress: "Shop 12, MI Road, Jaipur",
        sameDayCutoff: "14:00",
        isActive: true,
        kycStatus: "PENDING",
      },
      servicePins: [{ pinCode: "302001", isActive: false }],
    });
    expect(missingPins.completedCount).toBe(2);
    expect(missingPins.isStoreReady).toBe(false);
  });
});
