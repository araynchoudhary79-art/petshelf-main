import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AdminReturnsApiError,
  buildReturnsQueryString,
  decideAdminReturn,
  fetchAdminReturns,
  unwrapReturnsEnvelope,
} from "./returns-api";
import {
  getConsumablePolicyWarning,
  isSafeEvidenceUrl,
  validateReturnDecisionNotes,
} from "./returns-validation";

describe("returns-validation", () => {
  it("validates evidence URLs strictly and blocks XSS / unsafe protocols", () => {
    expect(isSafeEvidenceUrl("https://cdn.petshelf.in/returns/photo1.webp")).toBe(true);
    expect(isSafeEvidenceUrl("http://localhost:9000/petshelf/returns/p1.jpg")).toBe(true);
    expect(isSafeEvidenceUrl("http://127.0.0.1:9000/petshelf/p1.png")).toBe(true);
    expect(isSafeEvidenceUrl("/uploads/returns/p1.jpg")).toBe(true);

    expect(isSafeEvidenceUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeEvidenceUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeEvidenceUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeEvidenceUrl("//evil.example/payload.png")).toBe(false);
    expect(isSafeEvidenceUrl("http://evil.example/photo.jpg")).toBe(false);
    expect(isSafeEvidenceUrl("not a url")).toBe(false);
    expect(isSafeEvidenceUrl("")).toBe(false);
  });

  it("returns consumable policy warning only when isConsumable is true", () => {
    expect(getConsumablePolicyWarning(false)).toBeNull();
    expect(getConsumablePolicyWarning(true)).toContain("Consumable");
  });

  it("validates Approve/Reject/Refund resolution notes length", () => {
    expect(validateReturnDecisionNotes("REJECTED", "no").valid).toBe(false);
    expect(validateReturnDecisionNotes("APPROVED", "  Photo verified  ")).toEqual({
      valid: true,
      trimmed: "Photo verified",
    });
    expect(validateReturnDecisionNotes("REFUNDED", "x".repeat(501)).valid).toBe(false);
  });
});

describe("returns-api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes query string and unwraps { success, data, meta }", () => {
    expect(
      buildReturnsQueryString({
        status: "RETURN_REQUESTED",
        q: " PS-SUB-10 ",
        page: 2,
        limit: 20,
      }),
    ).toBe("status=RETURN_REQUESTED&q=PS-SUB-10&page=2&limit=20");

    const unwrapped = unwrapReturnsEnvelope({
      success: true,
      data: [{ id: "ret-1", subOrderNumber: "PS-SUB-10" }],
      meta: { page: 2, limit: 20, total: 25, totalPages: 2 },
    });
    expect(unwrapped.items).toHaveLength(1);
    expect(unwrapped.meta.totalPages).toBe(2);
  });

  it("handles 404 gracefully as endpointUnavailable", async () => {
    const fetch404 = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const res = await fetchAdminReturns(
      {},
      fetch404 as unknown as typeof fetch,
      "http://localhost:4000/api/v1",
    );
    expect(res.endpointUnavailable).toBe(true);
    expect(res.items).toEqual([]);
  });

  it("patches /admin/returns/:id and normalizes 400/401/403/404/409/502", async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { status: "REFUNDED" } }),
    });

    await decideAdminReturn(
      "ret-1",
      { status: "REFUNDED", notes: "Damaged pouch confirmed", restoreStock: false },
      okFetch as unknown as typeof fetch,
      "http://localhost:4000/api/v1",
    );
    expect(okFetch).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/admin/returns/ret-1",
      expect.objectContaining({
        method: "PATCH",
        credentials: "include",
        body: JSON.stringify({
          status: "REFUNDED",
          notes: "Damaged pouch confirmed",
          restoreStock: false,
        }),
      }),
    );

    for (const status of [400, 401, 403, 404, 409]) {
      const errFetch = vi.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => ({ error: { message: `HTTP ${status}` } }),
      });
      await expect(
        decideAdminReturn(
          "ret-1",
          { status: "REJECTED", notes: "Missing proof" },
          errFetch as unknown as typeof fetch,
          "http://localhost:4000/api/v1",
        ),
      ).rejects.toBeInstanceOf(AdminReturnsApiError);
    }

    const fetch502 = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    });
    await expect(
      fetchAdminReturns({}, fetch502 as unknown as typeof fetch, "http://localhost:4000/api/v1"),
    ).rejects.toMatchObject({ status: 502 });
  });
});
