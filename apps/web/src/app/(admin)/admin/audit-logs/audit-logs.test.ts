import { describe, expect, it, vi } from "vitest";
import {
  AuditLogsApiError,
  buildAuditLogsQueryString,
  fetchAdminAuditLogs,
  getAuditActionBadgeClass,
  normalizeAuditDateParam,
  safeFormatMetadataJson,
  validateAuditDateRange,
} from "./audit-logs-api";

describe("audit logs helpers", () => {
  it("normalizes YYYY-MM-DD dates into strict ISO-8601 datetime strings", () => {
    expect(normalizeAuditDateParam("2026-12-01", "start")).toBe("2026-12-01T00:00:00.000Z");
    expect(normalizeAuditDateParam("2026-12-31", "end")).toBe("2026-12-31T23:59:59.999Z");
    expect(normalizeAuditDateParam("  ", "start")).toBeUndefined();
    expect(normalizeAuditDateParam("not-a-date", "start")).toBeUndefined();
  });

  it("validates from <= to date range and builds clean query strings", () => {
    expect(validateAuditDateRange("2026-12-01", "2026-12-10")).toBeNull();
    expect(validateAuditDateRange("2026-12-20", "2026-12-10")).toBe(
      "'From' date must be on or before 'To' date.",
    );

    const qs = buildAuditLogsQueryString({
      actorId: "11111111-1111-4111-8111-111111111199",
      actorRole: "ADMIN",
      action: "SELLER_KYC_APPROVED",
      entityType: "Seller",
      from: "2026-12-01",
      to: "2026-12-31",
      page: 2,
      limit: 50,
    });
    expect(qs).toContain("actorId=11111111-1111-4111-8111-111111111199");
    expect(qs).toContain("from=2026-12-01T00%3A00%3A00.000Z");
    expect(qs).toContain("to=2026-12-31T23%3A59%3A59.999Z");
    expect(qs).toContain("page=2");
    expect(qs).toContain("limit=50");
  });

  it("formats metadata JSON safely and handles circular objects", () => {
    expect(safeFormatMetadataJson({ reason: "Verified PAN" })).toBe(
      '{\n  "reason": "Verified PAN"\n}',
    );
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(safeFormatMetadataJson(circular)).toBe("[Unserializable metadata]");
  });

  it("classifies audit action badge colors", () => {
    expect(getAuditActionBadgeClass("SELLER_KYC_APPROVED")).toContain("emerald");
    expect(getAuditActionBadgeClass("SELLER_KYC_REJECTED")).toContain("red");
    expect(getAuditActionBadgeClass("REFUND_INITIATED")).toContain("amber");
  });
});

describe("fetchAdminAuditLogs", () => {
  it("unwraps paginated { success, data, meta } envelope", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: [
            {
              id: "log-1",
              action: "SELLER_KYC_APPROVED",
              actorId: "11111111-1111-4111-8111-111111111199",
              actorRole: "ADMIN",
              entityType: "Seller",
              entityId: "s-1",
              metadata: { note: "All docs valid" },
              ipAddress: "203.0.113.10",
              createdAt: "2026-12-26T10:00:00.000Z",
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await fetchAdminAuditLogs({ page: 1 }, mockFetch, "http://localhost:4000");
    expect(res.items).toHaveLength(1);
    expect(res.meta.total).toBe(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/admin/audit-logs?page=1&limit=20",
      {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
  });

  it("rejects invalid UUID/date range before hitting network and handles 401/403/502", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(new Response("", { status: 403 }))
      .mockResolvedValueOnce(new Response("<html>502</html>", { status: 502 }));

    await expect(
      fetchAdminAuditLogs({ actorId: "bad-uuid" }, mockFetch, "http://localhost:4000"),
    ).rejects.toThrow(AuditLogsApiError);
    await expect(
      fetchAdminAuditLogs(
        { from: "2026-12-31", to: "2026-12-01" },
        mockFetch,
        "http://localhost:4000",
      ),
    ).rejects.toThrow(AuditLogsApiError);

    expect(mockFetch).not.toHaveBeenCalled();

    await expect(fetchAdminAuditLogs({}, mockFetch, "http://localhost:4000")).rejects.toMatchObject(
      { status: 401 },
    );
    await expect(fetchAdminAuditLogs({}, mockFetch, "http://localhost:4000")).rejects.toMatchObject(
      { status: 403 },
    );
    await expect(fetchAdminAuditLogs({}, mockFetch, "http://localhost:4000")).rejects.toMatchObject(
      { status: 502 },
    );
  });
});
