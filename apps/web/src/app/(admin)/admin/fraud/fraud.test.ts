import { describe, expect, it, vi } from "vitest";
import {
  FraudAlertsApiError,
  fetchAdminFraudAlerts,
  fetchAdminFraudAlertsDetailed,
  filterAndPaginateFraudAlerts,
  formatFraudRuleLabel,
  getFraudSeverityBadgeClass,
  resolveFraudEntityHref,
  type AdminFraudAlert,
} from "./fraud-api";

const SAMPLE_ALERTS: AdminFraudAlert[] = [
  {
    id: "HIGH_SELLER_CANCEL_REFUND_RATE:s-1",
    severity: "HIGH",
    ruleCode: "HIGH_SELLER_CANCEL_REFUND_RATE",
    entityType: "SELLER",
    entityId: "s-1",
    summary: 'Seller "PinkCity Paws" cancel/refund rate is 75% (3/4 sub-orders)',
    createdAt: "2026-12-26T10:00:00.000Z",
  },
  {
    id: "ACCOUNT_LOCKOUT_RISK:u-1",
    severity: "MEDIUM",
    ruleCode: "ACCOUNT_LOCKOUT_RISK",
    entityType: "USER",
    entityId: "u-1",
    summary: "Account has 3 failed login attempts",
    createdAt: "2026-12-26T09:00:00.000Z",
  },
  {
    id: "WEBHOOK_PROCESSING_ERROR:w-1",
    severity: "HIGH",
    ruleCode: "WEBHOOK_PROCESSING_ERROR",
    entityType: "WEBHOOK_EVENT",
    entityId: "w-1",
    summary: "Webhook payment.failed failed: timeout",
    createdAt: "2026-12-26T08:00:00.000Z",
  },
];

describe("fraud alerts helpers", () => {
  it("classifies severity badges and formats rule labels", () => {
    expect(getFraudSeverityBadgeClass("HIGH")).toContain("red");
    expect(getFraudSeverityBadgeClass("MEDIUM")).toContain("amber");
    expect(getFraudSeverityBadgeClass("LOW")).toContain("sky");
    expect(formatFraudRuleLabel("ORDER_VELOCITY_SPIKE")).toBe("ORDER VELOCITY SPIKE");
  });

  it("resolves safe entity links", () => {
    expect(resolveFraudEntityHref("ORDER", "ord-123")).toBe("/admin/orders/ord-123");
    expect(resolveFraudEntityHref("SELLER", "s-1")).toBe("/admin/sellers");
    expect(resolveFraudEntityHref("USER", "u-1")).toBe("/admin/users");
    expect(resolveFraudEntityHref("WEBHOOK_EVENT", "w-1")).toBeNull();
  });

  it("filters by severity, rule, and search and paginates accurately", () => {
    const highOnly = filterAndPaginateFraudAlerts(
      SAMPLE_ALERTS,
      { severity: "HIGH", ruleCode: "", search: "" },
      1,
      1,
    );
    expect(highOnly.total).toBe(2);
    expect(highOnly.totalPages).toBe(2);
    expect(highOnly.items).toHaveLength(1);

    const searchResult = filterAndPaginateFraudAlerts(
      SAMPLE_ALERTS,
      { severity: "ALL", ruleCode: "ACCOUNT_LOCKOUT_RISK", search: "failed login" },
      1,
      10,
    );
    expect(searchResult.total).toBe(1);
    expect(searchResult.items[0]?.entityId).toBe("u-1");
  });
});

describe("fraud alerts API client", () => {
  it("unwraps { success, data } envelope and falls back to null on 404 detailed endpoint", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: SAMPLE_ALERTS }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response("", { status: 404 }));

    const alerts = await fetchAdminFraudAlerts(mockFetch, "http://localhost:4000");
    expect(alerts).toHaveLength(3);

    const detailed = await fetchAdminFraudAlertsDetailed(mockFetch, "http://localhost:4000");
    expect(detailed).toBeNull();
  });

  it("handles 401, 403, and non-JSON 502 HTML errors safely", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(new Response("", { status: 403 }))
      .mockResolvedValueOnce(new Response("<html>502</html>", { status: 502 }));

    await expect(fetchAdminFraudAlerts(mockFetch, "http://localhost:4000")).rejects.toMatchObject({
      name: "FraudAlertsApiError",
      status: 401,
    });
    await expect(fetchAdminFraudAlerts(mockFetch, "http://localhost:4000")).rejects.toMatchObject({
      name: "FraudAlertsApiError",
      status: 403,
    });
    await expect(fetchAdminFraudAlerts(mockFetch, "http://localhost:4000")).rejects.toThrow(
      FraudAlertsApiError,
    );
  });
});
