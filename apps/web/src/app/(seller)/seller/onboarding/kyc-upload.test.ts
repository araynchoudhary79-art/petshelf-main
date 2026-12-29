import { describe, expect, it, vi } from "vitest";
import { MAX_KYC_BYTES, uploadKycDocument, validateKycFile, type XhrLike } from "./kyc-upload";

function makeFakeFile(name: string, type: string, size: number): File {
  return {
    name,
    type,
    size,
  } as unknown as File;
}

describe("validateKycFile", () => {
  it("accepts PDF, JPG, and PNG up to 10 MB", () => {
    expect(validateKycFile(makeFakeFile("pan.pdf", "application/pdf", 1024))).toEqual({
      valid: true,
    });
    expect(validateKycFile(makeFakeFile("gst.jpg", "image/jpeg", 500_000))).toEqual({
      valid: true,
    });
    expect(validateKycFile(makeFakeFile("bank.png", "image/png", MAX_KYC_BYTES))).toEqual({
      valid: true,
    });
  });

  it("rejects files larger than 10 MB", () => {
    const res = validateKycFile(makeFakeFile("huge.pdf", "application/pdf", MAX_KYC_BYTES + 1));
    expect(res.valid).toBe(false);
    expect(res.error).toContain("10 MB");
  });

  it("rejects unsupported MIME types", () => {
    const res = validateKycFile(makeFakeFile("script.exe", "application/x-msdownload", 1024));
    expect(res.valid).toBe(false);
    expect(res.error).toContain("Unsupported file type");
  });
});

describe("uploadKycDocument", () => {
  it("requests presigned URL, uploads via PUT with progress, and returns objectKey only", async () => {
    const progressValues: number[] = [];
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        uploadUrl: "https://minio.local/petshelf-seller-kyc/kyc/uuid.pdf?sig=123",
        objectKey: "kyc/uuid.pdf",
        bucket: "petshelf-seller-kyc",
        expiresInSeconds: 300,
        publicUrl: null,
      }),
    })) as unknown as typeof fetch;

    const createXhr = (): XhrLike => {
      const xhr: XhrLike = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        abort: vi.fn(),
        status: 200,
        upload: { onprogress: null },
        onload: null,
        onerror: null,
        onabort: null,
        send: vi.fn(() => {
          xhr.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
          xhr.onload?.();
        }),
      };
      return xhr;
    };

    const asset = await uploadKycDocument({
      file: makeFakeFile("pan.pdf", "application/pdf", 100),
      apiBaseUrl: "http://localhost:4000/api/v1",
      onProgress: (pct) => progressValues.push(pct),
      fetchFn: fetchMock,
      createXhr,
    });

    expect(asset).toEqual({
      objectKey: "kyc/uuid.pdf",
      fileName: "pan.pdf",
      contentType: "application/pdf",
      sizeBytes: 100,
    });
    expect("uploadUrl" in asset).toBe(false);
    expect(progressValues).toEqual([50, 100]);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/media/presign",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          purpose: "KYC_DOCUMENT",
          contentType: "application/pdf",
          sizeBytes: 100,
        }),
      }),
    );
  });

  it("throws when presign endpoint returns an HTTP error", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 400,
    })) as unknown as typeof fetch;

    await expect(
      uploadKycDocument({
        file: makeFakeFile("pan.pdf", "application/pdf", 100),
        apiBaseUrl: "http://localhost:4000/api/v1",
        fetchFn: fetchMock,
      }),
    ).rejects.toThrow("HTTP 400");
  });

  it("throws when direct PUT upload fails with non-2xx status", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        uploadUrl: "https://minio.local/presigned",
        objectKey: "kyc/uuid.pdf",
        bucket: "petshelf-seller-kyc",
        expiresInSeconds: 300,
        publicUrl: null,
      }),
    })) as unknown as typeof fetch;

    const createXhr = (): XhrLike => {
      const xhr: XhrLike = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        abort: vi.fn(),
        status: 403,
        upload: { onprogress: null },
        onload: null,
        onerror: null,
        onabort: null,
        send: vi.fn(() => {
          xhr.onload?.();
        }),
      };
      return xhr;
    };

    await expect(
      uploadKycDocument({
        file: makeFakeFile("pan.pdf", "application/pdf", 100),
        apiBaseUrl: "http://localhost:4000/api/v1",
        fetchFn: fetchMock,
        createXhr,
      }),
    ).rejects.toThrow("HTTP 403");
  });
});
