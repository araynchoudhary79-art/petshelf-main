import { afterEach, describe, expect, it, vi } from "vitest";
import { CitiesApiError, fetchCities, createCity } from "../app/(admin)/admin/cities/cities-api";
import {
  approveModerationProduct,
  fetchModerationProducts,
} from "../app/(admin)/admin/moderation/moderation-api";
import { createCategory, fetchCategories } from "../app/(admin)/_lib/taxonomy-api";
import {
  fetchSellerInventory,
  updateVariantInventory,
} from "../app/(seller)/seller/inventory/inventory-api";
import {
  fetchSellerProductById,
  fetchSellerProducts,
} from "../app/(seller)/seller/products/products-api";
import { evaluateRoleAccess, type AuthSession } from "./role-guard";

const PHASE2_PORTAL_ROUTES: Array<{
  route: string;
  requiredRole: "SELLER" | "ADMIN";
}> = [
  { route: "/seller/products", requiredRole: "SELLER" },
  { route: "/seller/products/new", requiredRole: "SELLER" },
  { route: "/seller/products/[id]", requiredRole: "SELLER" },
  { route: "/seller/inventory", requiredRole: "SELLER" },
  { route: "/admin/moderation", requiredRole: "ADMIN" },
  { route: "/admin/categories", requiredRole: "ADMIN" },
  { route: "/admin/brands", requiredRole: "ADMIN" },
  { route: "/admin/cities", requiredRole: "ADMIN" },
];

const ACTORS: Record<"UNAUTHENTICATED" | "CUSTOMER" | "SELLER" | "ADMIN", AuthSession | null> = {
  UNAUTHENTICATED: null,
  CUSTOMER: { userId: "cust-1", role: "CUSTOMER" },
  SELLER: { userId: "seller-1", role: "SELLER" },
  ADMIN: { userId: "admin-1", role: "ADMIN" },
};

describe("Phase 2 RBAC route guard matrix", () => {
  it.each(PHASE2_PORTAL_ROUTES)(
    "enforces $requiredRole access on $route across all actors",
    ({ requiredRole }) => {
      expect(evaluateRoleAccess(requiredRole, ACTORS.UNAUTHENTICATED)).toEqual({
        allowed: false,
        status: 401,
        reason: "UNAUTHENTICATED",
      });

      expect(evaluateRoleAccess(requiredRole, ACTORS.CUSTOMER)).toEqual({
        allowed: false,
        status: 403,
        reason: "FORBIDDEN",
      });

      if (requiredRole === "SELLER") {
        expect(evaluateRoleAccess(requiredRole, ACTORS.SELLER)).toEqual({ allowed: true });
        expect(evaluateRoleAccess(requiredRole, ACTORS.ADMIN)).toEqual({
          allowed: false,
          status: 403,
          reason: "FORBIDDEN",
        });
      } else {
        expect(evaluateRoleAccess(requiredRole, ACTORS.ADMIN)).toEqual({ allowed: true });
        expect(evaluateRoleAccess(requiredRole, ACTORS.SELLER)).toEqual({
          allowed: false,
          status: 403,
          reason: "FORBIDDEN",
        });
      }
    },
  );
});

describe("Phase 2 API 401/403 error normalization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockStatusResponse(status: number, body: Record<string, unknown> = {}) {
    return vi.fn().mockResolvedValue({
      ok: false,
      status,
      json: async () => body,
    });
  }

  it("normalizes 401 and 403 across Seller Products & Inventory APIs (including cross-seller IDOR)", async () => {
    const fetch401 = mockStatusResponse(401, { error: { message: "Unauthorized" } });
    await expect(fetchSellerProducts({}, fetch401 as unknown as typeof fetch)).rejects.toThrow(
      /401/,
    );
    await expect(
      fetchSellerProductById("prod-other-seller", fetch401 as unknown as typeof fetch),
    ).rejects.toThrow(/401/);

    const fetch403 = mockStatusResponse(403, { error: { message: "Forbidden" } });
    await expect(
      fetchSellerProductById("prod-other-seller", fetch403 as unknown as typeof fetch),
    ).rejects.toThrow(/403/);
    await expect(fetchSellerInventory(fetch403 as unknown as typeof fetch)).rejects.toThrow(/403/);
    await expect(
      updateVariantInventory("var-other-seller", 10, fetch403 as unknown as typeof fetch),
    ).rejects.toThrow(/403/);
  });

  it("normalizes 401 and 403 across Admin Moderation, Taxonomy, and Cities APIs", async () => {
    const fetch401 = mockStatusResponse(401);
    const fetch403 = mockStatusResponse(403);

    await expect(fetchModerationProducts({}, fetch401 as unknown as typeof fetch)).rejects.toThrow(
      /401/,
    );
    await expect(
      approveModerationProduct("prod-1", fetch403 as unknown as typeof fetch),
    ).rejects.toThrow(/403/);

    vi.stubGlobal("fetch", fetch401);
    await expect(fetchCategories()).rejects.toThrow(/401/);
    await expect(fetchCities()).rejects.toMatchObject({
      name: "CitiesApiError",
      status: 401,
    });

    vi.stubGlobal("fetch", fetch403);
    await expect(
      createCategory({
        name: "Dog Food",
        slug: "dog-food",
        species: "DOG",
        mappedSpecies: ["DOG"],
        isConsumable: true,
        returnWindowDays: 0,
        isActive: true,
      }),
    ).rejects.toThrow(/403/);
    await expect(
      createCity({
        name: "Jaipur",
        state: "Rajasthan",
        slug: "jaipur",
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(CitiesApiError);
    await expect(
      createCity({
        name: "Jaipur",
        state: "Rajasthan",
        slug: "jaipur",
        isActive: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
