import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { KycDocKeySchema } from "../sellers/dto/seller-portal.openapi.dto.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import {
  KYC_VIEW_EXPIRES_IN_SECONDS,
  MAX_IMAGE_BYTES,
  MAX_KYC_BYTES,
  PRESIGN_UPLOAD_EXPIRES_IN_SECONDS,
} from "./media-presign.dto.js";
import { MediaPresignService } from "./media-presign.service.js";
import { MediaStorageService } from "./media-storage.service.js";
import type { MediaStorageConfig } from "./media.types.js";

const config: MediaStorageConfig = {
  endpoint: "https://r2.example.com",
  region: "auto",
  accessKeyId: "test-access-key",
  secretAccessKey: "test-secret-key-123456",
  publicBucket: "petshelf-public",
  privateBucket: "petshelf-private",
  publicBaseUrl: "https://cdn.petshelf.in",
  forcePathStyle: false,
};

function createHarness() {
  const putCalls: Array<{
    bucket?: string | undefined;
    key?: string | undefined;
    expiresIn: number;
  }> = [];
  const getCalls: Array<{
    bucket?: string | undefined;
    key?: string | undefined;
    expiresIn: number;
  }> = [];
  const auditCalls: Array<Record<string, unknown>> = [];

  const storage = new MediaStorageService(config);
  const auditLog = {
    record: async (input: Record<string, unknown>) => {
      auditCalls.push(input);
    },
  } as unknown as AuditLogService;

  const service = new MediaPresignService(
    config,
    storage,
    auditLog,
    undefined,
    async (_client, command, opts) => {
      putCalls.push({
        bucket: command.input.Bucket,
        key: command.input.Key,
        expiresIn: opts.expiresIn,
      });
      return `https://signed-put.example.com/${command.input.Bucket}/${command.input.Key}`;
    },
    async (_client, command, opts) => {
      getCalls.push({
        bucket: command.input.Bucket,
        key: command.input.Key,
        expiresIn: opts.expiresIn,
      });
      return `https://signed-get.example.com/${command.input.Bucket}/${command.input.Key}`;
    },
  );

  return { service, putCalls, getCalls, auditCalls };
}

describe("MediaPresignService", () => {
  it("presigns 5-min PUT for SELLER PRODUCT_IMAGE into public bucket scoped to userId", async () => {
    const { service, putCalls } = createHarness();
    const res = await service.createPresignedUpload(
      { purpose: "PRODUCT_IMAGE", contentType: "image/webp", sizeBytes: 1024 * 200 },
      { userId: "seller-user-1", role: "SELLER" },
    );

    assert.equal(res.bucket, "petshelf-public");
    assert.equal(res.expiresInSeconds, PRESIGN_UPLOAD_EXPIRES_IN_SECONDS);
    assert.match(res.objectKey, /^uploads\/products\/seller-user-1\/[0-9a-f-]+\.webp$/);
    assert.equal(res.publicUrl, `https://cdn.petshelf.in/${res.objectKey}`);
    assert.equal(putCalls[0]?.expiresIn, 300);
  });

  it("presigns 5-min PUT for SELLER KYC_DOCUMENT into private bucket matching KycDocKeySchema", async () => {
    const { service } = createHarness();
    const res = await service.createPresignedUpload(
      { purpose: "KYC_DOCUMENT", contentType: "application/pdf", sizeBytes: MAX_KYC_BYTES },
      { userId: "seller-user-2", role: "SELLER" },
    );

    assert.equal(res.bucket, "petshelf-private");
    assert.equal(res.publicUrl, null);
    assert.equal(res.expiresInSeconds, 300);
    assert.match(res.objectKey, /^kyc\/seller-user-2\/[0-9a-f-]+\.pdf$/);
    assert.equal(KycDocKeySchema.safeParse(res.objectKey).success, true);
  });

  it("allows CUSTOMER to presign RETURN_PROOF into private bucket but blocks KYC and PRODUCT_IMAGE", async () => {
    const { service } = createHarness();

    const proof = await service.createPresignedUpload(
      { purpose: "RETURN_PROOF", contentType: "image/jpeg", sizeBytes: MAX_IMAGE_BYTES },
      { userId: "cust-1", role: "CUSTOMER" },
    );
    assert.equal(proof.bucket, "petshelf-private");
    assert.equal(proof.publicUrl, null);
    assert.match(proof.objectKey, /^uploads\/returns\/cust-1\/[0-9a-f-]+\.jpg$/);

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "KYC_DOCUMENT", contentType: "application/pdf", sizeBytes: 1024 },
          { userId: "cust-1", role: "CUSTOMER" },
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "PRODUCT_IMAGE", contentType: "image/png", sizeBytes: 1024 },
          { userId: "cust-1", role: "CUSTOMER" },
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "RETURN_PROOF", contentType: "image/png", sizeBytes: 1024 },
          { userId: "seller-1", role: "SELLER" },
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("rejects invalid MIME types and oversized images (>5MB) or KYC PDFs (>10MB)", async () => {
    const { service } = createHarness();

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "PRODUCT_IMAGE", contentType: "application/pdf", sizeBytes: 1024 },
          { userId: "seller-1", role: "SELLER" },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "PRODUCT_IMAGE", contentType: "image/jpeg", sizeBytes: MAX_IMAGE_BYTES + 1 },
          { userId: "seller-1", role: "SELLER" },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "KYC_DOCUMENT", contentType: "image/svg+xml", sizeBytes: 1024 },
          { userId: "seller-1", role: "SELLER" },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createPresignedUpload(
          { purpose: "KYC_DOCUMENT", contentType: "application/pdf", sizeBytes: MAX_KYC_BYTES + 1 },
          { userId: "seller-1", role: "SELLER" },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it("issues 60-second private GET URL for ADMIN KYC view and records AuditLogService entry", async () => {
    const { service, getCalls, auditCalls } = createHarness();
    const key = "kyc/seller-user-2/12345678-1234-4123-8123-1234567890ab.pdf";

    const res = await service.createKycViewUrl(
      key,
      { userId: "admin-1", role: "ADMIN" },
      "203.0.113.10",
    );

    assert.equal(res.bucket, "petshelf-private");
    assert.equal(res.objectKey, key);
    assert.equal(res.expiresInSeconds, KYC_VIEW_EXPIRES_IN_SECONDS);
    assert.equal(getCalls.length, 1);
    assert.equal(getCalls[0]?.bucket, "petshelf-private");
    assert.equal(getCalls[0]?.expiresIn, 60);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0]?.action, "ADMIN_VIEW_KYC_DOCUMENT");
    assert.equal(auditCalls[0]?.actorId, "admin-1");
    assert.equal(auditCalls[0]?.actorRole, "ADMIN");
    assert.equal(auditCalls[0]?.entityType, "KYC_DOCUMENT");
    assert.equal(auditCalls[0]?.entityId, key);
    assert.equal(auditCalls[0]?.ipAddress, "203.0.113.10");
  });

  it("rejects non-ADMIN roles and path-traversal or non-kyc keys on KYC viewer", async () => {
    const { service, auditCalls } = createHarness();

    await assert.rejects(
      () =>
        service.createKycViewUrl(
          "kyc/seller-1/doc.pdf",
          { userId: "seller-1", role: "SELLER" },
          "203.0.113.10",
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    const badKeys = [
      "../etc/passwd",
      "kyc/../secrets/file.pdf",
      "/kyc/seller-1/doc.pdf",
      "uploads/products/seller-1/image.jpg",
      "kyc/seller-1/doc\0.pdf",
      "kyc//seller-1/doc.pdf",
    ];
    for (const key of badKeys) {
      await assert.rejects(
        () => service.createKycViewUrl(key, { userId: "admin-1", role: "ADMIN" }, null),
        (err: unknown) => err instanceof BadRequestException,
        `Expected rejection for key="${key}"`,
      );
    }
    assert.equal(auditCalls.length, 0);
  });
});
