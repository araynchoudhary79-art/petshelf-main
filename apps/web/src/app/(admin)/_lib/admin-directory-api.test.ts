import { describe, expect, it, vi } from "vitest";
import {
  buildDirectoryQueryString,
  fetchAdminCustomers,
  fetchAdminSellers,
  unwrapPaginatedEnvelope,
  updateCustomerAccountStatus,
  updateSellerStoreStatus,
  validateSuspendReason,
} from "./admin-directory-api";

describe("buildDirectoryQueryString", () => {
  it("normalizes search, omits ALL filters, and includes pagination", () => {
    const qs = buildDirectoryQueryString({
      search: "  302001  ",
      status: "ALL",
      kycStatus: "PENDING",
      operationalStatus: "ACTIVE",
      page: 2,
      limit: 25,
    });

    expect(qs).toBe("q=302001&kycStatus=PENDING&operationalStatus=ACTIVE&page=2&limit=25");
  });
});

describe("unwrapPaginatedEnvelope", () => {
  it("unwraps { success: true, data, meta } payloads", () => {
    const result = unwrapPaginatedEnvelope<{ id: string }>({
      success: true,
      data: [{ id: "u-1" }],
      meta: { page: 2, limit: 10, total: 25, totalPages: 3 },
    });

    expect(result.items).toEqual([{ id: "u-1" }]);
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
  });
});

describe("suspend & reactivate validation and API calls", () => {
  it("rejects empty or short suspension reasons before calling fetch", async () => {
    expect(validateSuspendReason("   ").valid).toBe(false);
    expect(validateSuspendReason("spam").valid).toBe(false);

    const fetchMock = vi.fn() as unknown as typeof fetch;
    await expect(
      updateCustomerAccountStatus(
        "u-1",
        "SUSPEND",
        "   ",
        fetchMock,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toThrow("at least 5 characters");
    await expect(
      updateSellerStoreStatus("s-1", "SUSPEND", "no", fetchMock, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("at least 5 characters");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles 401/403 and network errors cleanly", async () => {
    const forbidden = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    await expect(
      fetchAdminCustomers({ page: 1 }, forbidden, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("403");

    const networkErr = vi.fn(async () => {
      throw new Error("Connection reset");
    }) as unknown as typeof fetch;
    await expect(
      fetchAdminSellers({ page: 1 }, networkErr, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("Connection reset");
  });

  it("sends trimmed reason on suspend and reactivates without reason", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;

    const suspended = await updateSellerStoreStatus(
      "s-1",
      "SUSPEND",
      "  Repeated stockouts  ",
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(suspended).toEqual({
      operationalStatus: "SUSPENDED",
      reason: "Repeated stockouts",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:4000/api/v1/admin/sellers/s-1/kyc",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "SUSPENDED", reason: "Repeated stockouts" }),
      }),
    );

    const reactivated = await updateCustomerAccountStatus(
      "u-1",
      "REACTIVATE",
      undefined,
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(reactivated).toEqual({ status: "ACTIVE", reason: undefined });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:4000/api/v1/admin/users/u-1/status",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ isActive: true }),
      }),
    );
  });
});
