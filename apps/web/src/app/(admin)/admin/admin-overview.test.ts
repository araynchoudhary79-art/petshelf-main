import { describe, expect, it } from "vitest";
import { mapAdminPhase1Summary } from "./admin-overview";

describe("mapAdminPhase1Summary", () => {
  it("computes pending KYC, active sellers, total customers, and suspended accounts", () => {
    const summary = mapAdminPhase1Summary({
      sellers: [
        {
          id: "s1",
          storeName: "PinkCity Paws",
          ownerName: "Rohan",
          primaryPin: "302001",
          kycStatus: "PENDING",
          operationalStatus: "PAUSED",
          serviceablePinsCount: 3,
          sameDayCutoff: "14:00",
        },
        {
          id: "s2",
          storeName: "Jaipur Tails",
          ownerName: "Meera",
          primaryPin: "302015",
          kycStatus: "APPROVED",
          operationalStatus: "ACTIVE",
          serviceablePinsCount: 5,
          sameDayCutoff: "15:00",
        },
        {
          id: "s3",
          storeName: "Blocked Store",
          ownerName: "Vikram",
          primaryPin: "302017",
          kycStatus: "REJECTED",
          operationalStatus: "SUSPENDED",
          serviceablePinsCount: 0,
          sameDayCutoff: "14:00",
        },
      ],
      sellersTotal: 3,
      customers: [
        {
          id: "u1",
          name: "Ananya",
          phone: "9829012345",
          status: "ACTIVE",
          ordersCount: 2,
          lifetimeSpendPaise: 150000,
          joinedAt: "2026-12-20",
        },
        {
          id: "u2",
          name: "Suspended User",
          phone: "9829012346",
          status: "SUSPENDED",
          ordersCount: 0,
          lifetimeSpendPaise: 0,
          joinedAt: "2026-12-21",
        },
      ],
      customersTotal: 42,
    });

    expect(summary).toEqual({
      pendingKycCount: 1,
      activeSellersCount: 1,
      totalCustomersCount: 42,
      suspendedAccountsCount: 2,
    });
  });
});
