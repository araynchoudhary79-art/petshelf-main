import { describe, expect, it, vi } from "vitest";
import {
  AnalyticsApiError,
  buildAnalyticsQueryString,
  computeShareBps,
  fetchAdminAnalytics,
  fetchAdminAnalyticsBreakdown,
  fetchAdminOverview,
  formatBpsPercent,
  formatPaiseString,
  parsePaiseBigInt,
} from "./analytics-api";

describe("admin analytics helpers", () => {
  it("parses and formats BigInt paise strings without float drift", () => {
    expect(parsePaiseBigInt("8450000")).toBe(8450000n);
    expect(parsePaiseBigInt("0")).toBe(0n);
    expect(parsePaiseBigInt("invalid")).toBe(0n);
    expect(parsePaiseBigInt("-100")).toBe(0n);
    expect(formatPaiseString("8450000")).toBe("₹84,500");
    expect(formatPaiseString("104901", true)).toBe("₹1,049.01");
  });

  it("computes share basis points safely including zero-GMV denominator", () => {
    expect(computeShareBps("50000", "200000")).toBe(2500);
    expect(computeShareBps("100000", "0")).toBe(0);
    expect(computeShareBps("0", "100000")).toBe(0);
    expect(computeShareBps("150000", "100000")).toBe(10000);
    expect(formatBpsPercent(2500)).toBe("25.00%");
    expect(formatBpsPercent(250)).toBe("2.50%");
    expect(formatBpsPercent(0)).toBe("0.00%");
  });

  it("normalizes optional analytics query strings", () => {
    expect(buildAnalyticsQueryString()).toBe("");
    expect(buildAnalyticsQueryString({ from: "  ", to: "", cityId: undefined })).toBe("");
    expect(
      buildAnalyticsQueryString({
        from: "2026-12-01T00:00:00.000Z",
        cityId: "jaipur-1",
      }),
    ).toBe("?from=2026-12-01T00%3A00%3A00.000Z&cityId=jaipur-1");
  });
});

describe("admin analytics API client", () => {
  it("unwraps { success, data } envelope for overview and analytics with credentials", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              totalUsers: 42,
              activeSellers: 8,
              pendingKycSellers: 2,
              pendingModerationProducts: 5,
              totalOrders: 120,
              pendingReturns: 1,
              totalGmvPaise: "8450000",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              gmvPaise: "8450000",
              commissionPaise: "845000",
              totalOrders: 120,
              activeSellers: 8,
              ordersByStatus: { CONFIRMED: 40, DELIVERED: 80 },
              pendingApprovals: { sellersKyc: 2, productsModeration: 5, total: 7 },
              citySales: [
                { cityId: "c1", cityName: "Jaipur", orderCount: 120, gmvPaise: "8450000" },
              ],
              topCategories: [
                {
                  categoryId: "cat1",
                  categoryName: "Dog Food",
                  itemCount: 50,
                  gmvPaise: "5000000",
                },
              ],
              returnRateBps: 250,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const overview = await fetchAdminOverview(mockFetch, "http://localhost:4000/");
    expect(overview.totalGmvPaise).toBe("8450000");
    expect(mockFetch).toHaveBeenNthCalledWith(1, "http://localhost:4000/api/v1/admin/overview", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });

    const analytics = await fetchAdminAnalytics(
      { cityId: "c1" },
      mockFetch,
      "http://localhost:4000/api/v1",
    );
    expect(analytics.citySales[0]?.cityName).toBe("Jaipur");
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      "http://localhost:4000/api/v1/admin/analytics?cityId=c1",
      {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
  });

  it("returns null on 404 for optional breakdown endpoint", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: { code: "NOT_FOUND" } }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await fetchAdminAnalyticsBreakdown(
      undefined,
      mockFetch,
      "http://localhost:4000",
    );
    expect(result).toBeNull();
  });

  it("handles 401, 403, and non-JSON 502 HTML errors safely", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "FORBIDDEN", message: "Admin only" },
          }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("<html><body>502 Bad Gateway</body></html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        }),
      );

    await expect(fetchAdminOverview(mockFetch, "http://localhost:4000")).rejects.toMatchObject({
      name: "AnalyticsApiError",
      status: 401,
    });
    await expect(fetchAdminOverview(mockFetch, "http://localhost:4000")).rejects.toMatchObject({
      name: "AnalyticsApiError",
      status: 403,
      message: "Admin only",
    });
    await expect(
      fetchAdminAnalytics(undefined, mockFetch, "http://localhost:4000"),
    ).rejects.toThrow(AnalyticsApiError);
  });
});
