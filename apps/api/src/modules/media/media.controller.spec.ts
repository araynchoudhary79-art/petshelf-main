import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request } from "express";
import "reflect-metadata";
import { ROLES_KEY } from "../auth/auth.decorators.js";
import type { MediaOptimizeService } from "./media-optimize.service.js";
import { MediaController } from "./media.controller.js";
import type { MediaPresignService } from "./media-presign.service.js";

describe("MediaController", () => {
  it("declares role metadata locking KYC viewer to ADMIN and optimize to SELLER/ADMIN", () => {
    const presignRoles = Reflect.getMetadata(ROLES_KEY, MediaController.prototype.presign) as
      string[] | undefined;
    const viewRoles = Reflect.getMetadata(ROLES_KEY, MediaController.prototype.presignKycView) as
      string[] | undefined;
    const optimizeRoles = Reflect.getMetadata(ROLES_KEY, MediaController.prototype.optimize) as
      string[] | undefined;

    assert.deepEqual(presignRoles, ["CUSTOMER", "SELLER", "ADMIN"]);
    assert.deepEqual(viewRoles, ["ADMIN"]);
    assert.deepEqual(optimizeRoles, ["SELLER", "ADMIN"]);
  });

  it("delegates presign, presignKycView, and optimize using authenticated user identity", async () => {
    const calls: Array<{ fn: string; args: unknown[] }> = [];
    const presignService = {
      createPresignedUpload: async (body: unknown, actor: unknown) => {
        calls.push({ fn: "createPresignedUpload", args: [body, actor] });
        return {
          uploadUrl: "https://put.example.com",
          objectKey: "kyc/seller-1/uuid.pdf",
          bucket: "petshelf-private",
          expiresInSeconds: 300,
          publicUrl: null,
        };
      },
      createKycViewUrl: async (key: string, actor: unknown, ipAddress: string | null) => {
        calls.push({ fn: "createKycViewUrl", args: [key, actor, ipAddress] });
        return {
          viewUrl: "https://get.example.com",
          objectKey: key,
          bucket: "petshelf-private",
          expiresInSeconds: 60,
        };
      },
    } as unknown as MediaPresignService;

    const optimizeService = {
      enqueueOptimization: async (body: unknown, actor: unknown) => {
        calls.push({ fn: "enqueueOptimization", args: [body, actor] });
        return {
          jobId: "opt-1",
          sourceKey: "uploads/products/seller-1/photo.jpg",
          optimizedKey: "optimized/products/seller-1/photo.webp",
          optimizedPublicUrl: "https://cdn.petshelf.in/optimized/products/seller-1/photo.webp",
          status: "QUEUED" as const,
        };
      },
    } as unknown as MediaOptimizeService;

    const controller = new MediaController(presignService, optimizeService);

    const upload = await controller.presign(
      { userId: "seller-1", role: "SELLER", jti: "jti-1" },
      { purpose: "KYC_DOCUMENT", contentType: "application/pdf", sizeBytes: 2048 },
    );
    assert.equal(upload.expiresInSeconds, 300);

    const view = await controller.presignKycView(
      { userId: "admin-1", role: "ADMIN", jti: "jti-2" },
      { key: "kyc/seller-1/uuid.pdf" },
      { ip: "198.51.100.42", socket: { remoteAddress: "127.0.0.1" } } as unknown as Request,
    );
    assert.equal(view.expiresInSeconds, 60);

    const optimized = await controller.optimize(
      { userId: "seller-1", role: "SELLER", jti: "jti-3" },
      { objectKey: "uploads/products/seller-1/photo.jpg", contentType: "image/jpeg" },
    );
    assert.equal(optimized.status, "QUEUED");

    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0]?.args[1], { userId: "seller-1", role: "SELLER" });
    assert.deepEqual(calls[1]?.args, [
      "kyc/seller-1/uuid.pdf",
      { userId: "admin-1", role: "ADMIN" },
      "198.51.100.42",
    ]);
    assert.deepEqual(calls[2]?.args[1], { userId: "seller-1", role: "SELLER" });
  });
});
