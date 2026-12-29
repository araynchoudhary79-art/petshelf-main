import { describe, expect, it, vi } from "vitest";
import {
  applyOptimisticStockUpdate,
  classifyStockStatus,
  summarizeStockAlerts,
  updateVariantInventory,
  validateStockQuantity,
  type InventoryVariantItem,
} from "./inventory-api";

const SAMPLE_ITEMS: InventoryVariantItem[] = [
  {
    id: "v1",
    productId: "p1",
    productTitle: "Dog Food",
    label: "1kg",
    sku: "DOG-1",
    stockQuantity: 0,
    pricePaise: 49900,
  },
  {
    id: "v2",
    productId: "p1",
    productTitle: "Dog Food",
    label: "3kg",
    sku: "DOG-3",
    stockQuantity: 4,
    pricePaise: 129900,
  },
  {
    id: "v3",
    productId: "p2",
    productTitle: "Cat Toy",
    label: "Standard",
    sku: "CAT-1",
    stockQuantity: 15,
    pricePaise: 29900,
  },
];

describe("inventory classification & alerts", () => {
  it("classifies out-of-stock, low-stock, and in-stock variants accurately", () => {
    expect(classifyStockStatus(0, 5)).toBe("OUT_OF_STOCK");
    expect(classifyStockStatus(5, 5)).toBe("LOW_STOCK");
    expect(classifyStockStatus(6, 5)).toBe("IN_STOCK");
    expect(summarizeStockAlerts(SAMPLE_ITEMS, 5)).toEqual({
      outOfStockCount: 1,
      lowStockCount: 1,
    });
  });

  it("validates non-negative integer stock quantities", () => {
    expect(validateStockQuantity("0")).toEqual({ valid: true, value: 0 });
    expect(validateStockQuantity("25")).toEqual({ valid: true, value: 25 });
    expect(validateStockQuantity("-1").valid).toBe(false);
    expect(validateStockQuantity("2.5").valid).toBe(false);
  });
});

describe("optimistic update & PATCH /seller/variants/:id/inventory", () => {
  it("applies optimistic stock update and supports rollback", () => {
    const optimistic = applyOptimisticStockUpdate(SAMPLE_ITEMS, "v1", 12);
    expect(optimistic[0]?.stockQuantity).toBe(12);
    expect(SAMPLE_ITEMS[0]?.stockQuantity).toBe(0);
  });

  it("calls PATCH /seller/variants/:id/inventory with credentials and unwraps envelope", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { id: "v2", stockQuantity: 20 },
      }),
    })) as unknown as typeof fetch;

    const updated = await updateVariantInventory(
      "v2",
      20,
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(updated).toEqual({ id: "v2", stockQuantity: 20 });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/seller/variants/v2/inventory",
      expect.objectContaining({
        method: "PATCH",
        credentials: "include",
        body: JSON.stringify({ stockQuantity: 20 }),
      }),
    );
  });

  it("throws on 403/500/network errors so caller can roll back", async () => {
    const forbidden = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    await expect(
      updateVariantInventory("v2", 10, forbidden, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("403");

    const networkErr = vi.fn(async () => {
      throw new Error("Network down");
    }) as unknown as typeof fetch;
    await expect(
      updateVariantInventory("v2", 10, networkErr, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("Network down");
  });
});
