import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SellerOrdersApiError,
  buildSubOrdersQueryString,
  fetchSellerSubOrderDetail,
  fetchSellerSubOrders,
  unwrapSubOrdersEnvelope,
  updateSellerSubOrderStatus,
} from "./orders-api";
import {
  canOpenPackShipModal,
  isValidStatusTransition,
  validateCancelReason,
  validatePackShipInput,
} from "./orders-validation";

describe("orders-validation", () => {
  it("enforces SubOrder fulfillment state transitions", () => {
    expect(isValidStatusTransition("CONFIRMED", "PACKED")).toBe(true);
    expect(isValidStatusTransition("CONFIRMED", "SHIPPED")).toBe(false);
    expect(isValidStatusTransition("PACKED", "SHIPPED")).toBe(true);
    expect(isValidStatusTransition("DELIVERED", "CANCELLED")).toBe(false);

    expect(canOpenPackShipModal("CONFIRMED")).toBe(true);
    expect(canOpenPackShipModal("PACKED")).toBe(true);
    expect(canOpenPackShipModal("SHIPPED")).toBe(false);
  });

  it("requires courierName and trackingNumber when shipping", () => {
    const invalid = validatePackShipInput({
      currentStatus: "PACKED",
      targetStatus: "SHIPPED",
      courierPreset: "Other",
      customCourierName: " ",
      trackingNumber: "12",
      batchExpiryNotes: "",
      hasConsumableItems: false,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.courierName).toBeDefined();
    expect(invalid.errors.trackingNumber).toBeDefined();

    const valid = validatePackShipInput({
      currentStatus: "PACKED",
      targetStatus: "SHIPPED",
      courierPreset: "Delhivery",
      customCourierName: "",
      trackingNumber: "AWB123456789",
      batchExpiryNotes: "",
      hasConsumableItems: false,
    });
    expect(valid.valid).toBe(true);
    expect(valid.resolvedCourierName).toBe("Delhivery");
  });

  it("requires batchExpiryNotes when order contains consumable items", () => {
    const missingBatch = validatePackShipInput({
      currentStatus: "CONFIRMED",
      targetStatus: "PACKED",
      courierPreset: "Delhivery",
      customCourierName: "",
      trackingNumber: "",
      batchExpiryNotes: "  ",
      hasConsumableItems: true,
    });
    expect(missingBatch.valid).toBe(false);
    expect(missingBatch.errors.batchExpiryNotes).toBeDefined();

    const withBatch = validatePackShipInput({
      currentStatus: "CONFIRMED",
      targetStatus: "PACKED",
      courierPreset: "Delhivery",
      customCourierName: "",
      trackingNumber: "",
      batchExpiryNotes: "Batch B2026-12, Exp 2027-12",
      hasConsumableItems: true,
    });
    expect(withBatch.valid).toBe(true);
    expect(validateCancelReason("ab").valid).toBe(false);
  });
});

describe("orders-api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes query strings and unwraps paginated envelope", () => {
    expect(
      buildSubOrdersQueryString({
        status: "CONFIRMED",
        q: " PS-SUB-101 ",
        page: 2,
        limit: 20,
      }),
    ).toBe("status=CONFIRMED&q=PS-SUB-101&page=2&limit=20");

    const unwrapped = unwrapSubOrdersEnvelope({
      success: true,
      data: [{ id: "sub-1", subOrderNumber: "PS-SUB-1" }],
      meta: { page: 2, limit: 20, total: 25, totalPages: 2 },
    });
    expect(unwrapped.items).toHaveLength(1);
    expect(unwrapped.meta.totalPages).toBe(2);
  });

  it("fetches sub-orders, details, and updates status with credentials include", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [{ id: "sub-1", subOrderNumber: "PS-SUB-1", status: "CONFIRMED" }],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { id: "sub-1", subOrderNumber: "PS-SUB-1", items: [] },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { id: "sub-1", status: "SHIPPED", courierName: "Delhivery" },
        }),
      });

    const list = await fetchSellerSubOrders({}, fetchMock as unknown as typeof fetch);
    expect(list.items[0]?.id).toBe("sub-1");

    const detail = await fetchSellerSubOrderDetail("sub-1", fetchMock as unknown as typeof fetch);
    expect(detail.subOrderNumber).toBe("PS-SUB-1");

    const updated = await updateSellerSubOrderStatus(
      "sub-1",
      {
        status: "SHIPPED",
        courierName: "Delhivery",
        trackingNumber: "AWB999",
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(updated.status).toBe("SHIPPED");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/seller\/sub-orders\/sub-1\/status$/),
      expect.objectContaining({ method: "PATCH", credentials: "include" }),
    );
  });

  it("handles 401, 403, and non-JSON 502 responses cleanly", async () => {
    const fetch401 = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: "Unauthorized" } }),
    });
    await expect(
      fetchSellerSubOrders({}, fetch401 as unknown as typeof fetch),
    ).rejects.toMatchObject({ name: "SellerOrdersApiError", status: 401 });

    const fetch403 = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: "Forbidden" } }),
    });
    await expect(
      fetchSellerSubOrderDetail("sub-other", fetch403 as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(SellerOrdersApiError);

    const fetch502 = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    });
    await expect(
      fetchSellerSubOrders({}, fetch502 as unknown as typeof fetch),
    ).rejects.toMatchObject({ status: 502 });
  });
});
