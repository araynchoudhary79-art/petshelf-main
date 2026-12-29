import { describe, expect, it, vi } from "vitest";
import {
  applyModerationTransition,
  approveModerationProduct,
  buildModerationQueryString,
  delistModerationProduct,
  fetchModerationProducts,
  unwrapModerationEnvelope,
  validateDelistReason,
  type ModerationProductItem,
} from "./moderation-api";

const SAMPLE_ITEM: ModerationProductItem = {
  id: "p-1",
  title: "Salmon Oil",
  sellerName: "PinkCity Paws",
  city: "Jaipur",
  brand: "PetCare",
  category: "Supplements",
  species: "DOG",
  lifeStage: "ADULT",
  isConsumable: true,
  consumableNotes: "12 months shelf life",
  status: "PENDING_APPROVAL",
  images: [],
  variants: [],
};

describe("buildModerationQueryString & unwrapModerationEnvelope", () => {
  it("normalizes status, species, consumableOnly, search, and page", () => {
    const qs = buildModerationQueryString({
      status: "PENDING_APPROVAL",
      species: "DOG",
      consumableOnly: true,
      search: "  salmon ",
      page: 2,
    });
    expect(qs).toBe(
      "status=PENDING_APPROVAL&species=DOG&isConsumable=true&search=salmon&page=2&limit=20",
    );
  });

  it("unwraps { success: true, data, meta } and handles 401/403/network errors", async () => {
    const unwrapped = unwrapModerationEnvelope({
      success: true,
      data: [SAMPLE_ITEM],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(unwrapped.items).toHaveLength(1);

    const forbidden = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    await expect(
      fetchModerationProducts({ page: 1 }, forbidden, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("403");

    const networkErr = vi.fn(async () => {
      throw new Error("Timeout");
    }) as unknown as typeof fetch;
    await expect(
      fetchModerationProducts({ page: 1 }, networkErr, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("Timeout");
  });
});

describe("delist validation & queue transitions", () => {
  it("rejects empty/short delist reasons and accepts valid trimmed reason", async () => {
    expect(validateDelistReason("   ").valid).toBe(false);
    expect(validateDelistReason("bad").valid).toBe(false);
    expect(validateDelistReason("  Missing expiry date  ").trimmed).toBe("Missing expiry date");

    const fetchMock = vi.fn() as unknown as typeof fetch;
    await expect(
      delistModerationProduct("p-1", "   ", fetchMock, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("at least 5 characters");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("transitions approve -> delist -> relist and clears rejectionReason on relist", () => {
    const approved = applyModerationTransition([SAMPLE_ITEM], "p-1", "APPROVED");
    expect(approved[0]?.status).toBe("APPROVED");

    const delisted = applyModerationTransition(approved, "p-1", "REJECTED", "Misleading pricing");
    expect(delisted[0]?.status).toBe("REJECTED");
    expect(delisted[0]?.rejectionReason).toBe("Misleading pricing");

    const relisted = applyModerationTransition(delisted, "p-1", "APPROVED");
    expect(relisted[0]?.status).toBe("APPROVED");
    expect("rejectionReason" in (relisted[0] ?? {})).toBe(false);
  });

  it("calls PATCH /admin/products/:id/moderate with APPROVED / REJECTED payloads", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;

    await approveModerationProduct("p-1", fetchMock, "http://localhost:4000/api/v1");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/admin/products/p-1/moderate",
      expect.objectContaining({
        method: "PATCH",
        credentials: "include",
        body: JSON.stringify({ status: "APPROVED" }),
      }),
    );

    await delistModerationProduct(
      "p-1",
      "Missing expiry",
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/admin/products/p-1/moderate",
      expect.objectContaining({
        method: "PATCH",
        credentials: "include",
        body: JSON.stringify({ status: "REJECTED", reason: "Missing expiry" }),
      }),
    );
  });
});
