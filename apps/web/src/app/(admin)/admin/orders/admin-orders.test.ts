import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AdminOrdersApiError,
  buildAdminOrdersQueryString,
  fetchAdminOrders,
  unwrapAdminOrdersEnvelope,
} from "./admin-orders-api";

describe("admin-orders-api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes query string parameters cleanly", () => {
    expect(
      buildAdminOrdersQueryString({
        status: "CONFIRMED",
        sellerId: "seller-123",
        search: " PS-JPR-001 ",
        page: 2,
        limit: 20,
      }),
    ).toBe("status=CONFIRMED&sellerId=seller-123&search=PS-JPR-001&page=2&limit=20");

    expect(buildAdminOrdersQueryString({ status: "ALL", page: 0 })).toBe("page=1&limit=20");
  });

  it("unwraps paginated { success, data, meta } envelope", () => {
    const res = unwrapAdminOrdersEnvelope({
      success: true,
      data: [{ id: "ord-1", orderNumber: "PS-JPR-1" }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.orderNumber).toBe("PS-JPR-1");
    expect(res.meta.total).toBe(1);
  });

  it("fetches /admin/orders with credentials include and handles 401/403/502", async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [
          {
            id: "ord-1",
            orderNumber: "PS-JPR-101",
            cityName: "Jaipur",
            status: "CONFIRMED",
            totalPaise: "479800",
            subOrders: [],
            createdAt: "2026-12-26T10:00:00.000Z",
          },
        ],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    });

    const result = await fetchAdminOrders(
      { status: "CONFIRMED" },
      okFetch as unknown as typeof fetch,
    );
    expect(result.items[0]?.totalPaise).toBe("479800");
    expect(okFetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/orders\?status=CONFIRMED&page=1&limit=20$/),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );

    const fetch401 = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: "Unauthorized" } }),
    });
    await expect(fetchAdminOrders({}, fetch401 as unknown as typeof fetch)).rejects.toMatchObject({
      name: "AdminOrdersApiError",
      status: 401,
    });

    const fetch403 = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: "Forbidden" } }),
    });
    await expect(fetchAdminOrders({}, fetch403 as unknown as typeof fetch)).rejects.toBeInstanceOf(
      AdminOrdersApiError,
    );

    const fetch502 = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    });
    await expect(fetchAdminOrders({}, fetch502 as unknown as typeof fetch)).rejects.toMatchObject({
      status: 502,
    });
  });
});
