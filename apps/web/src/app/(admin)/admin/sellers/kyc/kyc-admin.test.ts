import { describe, expect, it, vi } from "vitest";
import {
  approveSellerKyc,
  presignKycDocumentView,
  rejectSellerKyc,
  validateRejectionReason,
} from "./kyc-admin-api";
import { computeRemainingSeconds, isPreviewExpired } from "./kyc-viewer";

describe("presignKycDocumentView", () => {
  it("calls POST /media/kyc/presign-view with credentials and { key }, mapping viewUrl", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          viewUrl: "https://minio.local/petshelf-seller-kyc/kyc/pan.pdf?sig=1",
          objectKey: "kyc/seller-1/pan.pdf",
          bucket: "petshelf-seller-kyc",
          expiresInSeconds: 60,
        },
      }),
    })) as unknown as typeof fetch;

    const result = await presignKycDocumentView(
      "kyc/seller-1/pan.pdf",
      fetchMock,
      "http://localhost:4000/api/v1",
    );

    expect(result.expiresInSeconds).toBe(60);
    expect(result.viewUrl).toContain("kyc/pan.pdf");
    expect(result.url).toContain("kyc/pan.pdf");
    expect(result.expiresAt).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/media/kyc/presign-view",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({ key: "kyc/seller-1/pan.pdf" }),
      }),
    );
  });

  it("throws a clear error on 403 Forbidden or network failure", async () => {
    const forbiddenFetch = vi.fn(async () => ({
      ok: false,
      status: 403,
    })) as unknown as typeof fetch;

    await expect(
      presignKycDocumentView(
        "kyc/seller-1/pan.pdf",
        forbiddenFetch,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toThrow("403");

    const networkErrorFetch = vi.fn(async () => {
      throw new Error("Network down");
    }) as unknown as typeof fetch;

    await expect(
      presignKycDocumentView(
        "kyc/seller-1/pan.pdf",
        networkErrorFetch,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toThrow("Network down");
  });
});

describe("kyc-viewer countdown helpers", () => {
  it("computes remaining seconds accurately and detects 60s expiry boundary", () => {
    const now = 1_000_000;
    const expiresAt = now + 60_000;

    expect(computeRemainingSeconds(expiresAt, now)).toBe(60);
    expect(isPreviewExpired(expiresAt, now)).toBe(false);
    expect(computeRemainingSeconds(expiresAt, now + 59_500)).toBe(1);
    expect(isPreviewExpired(expiresAt, now + 59_500)).toBe(false);
    expect(computeRemainingSeconds(expiresAt, expiresAt)).toBe(0);
    expect(isPreviewExpired(expiresAt, expiresAt)).toBe(true);
    expect(isPreviewExpired(expiresAt, expiresAt + 5000)).toBe(true);
  });
});

describe("KYC Approve / Reject actions & validation", () => {
  it("rejects empty, whitespace, or too-short rejection reasons", async () => {
    expect(validateRejectionReason("   ").valid).toBe(false);
    expect(validateRejectionReason("bad").valid).toBe(false);
    expect(validateRejectionReason("Blurry PAN image").valid).toBe(true);

    const fetchMock = vi.fn() as unknown as typeof fetch;
    await expect(
      rejectSellerKyc("seller-1", "   ", fetchMock, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("at least 5 characters");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends PATCH /admin/sellers/:id/kyc with status and trimmed reason", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
    })) as unknown as typeof fetch;

    const rejected = await rejectSellerKyc(
      "seller-1",
      "  PAN image is unreadable  ",
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(rejected.reason).toBe("PAN image is unreadable");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:4000/api/v1/admin/sellers/seller-1/kyc",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "REJECTED", reason: "PAN image is unreadable" }),
      }),
    );

    await approveSellerKyc("seller-2", fetchMock, "http://localhost:4000/api/v1");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:4000/api/v1/admin/sellers/seller-2/kyc",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "APPROVED" }),
      }),
    );
  });
});
