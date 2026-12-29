import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { type ImageOptimizationQueueService } from "./image-optimization.worker.js";
import { MediaOptimizeService } from "./media-optimize.service.js";
import { MediaStorageService } from "./media-storage.service.js";
import { type MediaStorageConfig } from "./media.types.js";

const config: MediaStorageConfig = {
  endpoint: "http://localhost:9000",
  region: "auto",
  accessKeyId: "test",
  secretAccessKey: "test",
  publicBucket: "petshelf-public-dev",
  privateBucket: "petshelf-private-dev",
  publicBaseUrl: "https://media.petshelf.in",
  forcePathStyle: true,
};

function createService() {
  const enqueued: unknown[] = [];
  const queueService = {
    enqueue: async (payload: unknown) => {
      enqueued.push(payload);
      return { jobId: "opt-job-1" };
    },
  } as unknown as ImageOptimizationQueueService;

  const storage = new MediaStorageService(config);
  const service = new MediaOptimizeService(queueService, storage);
  return { service, enqueued };
}

describe("MediaOptimizeService", () => {
  it("enqueues WebP optimization for SELLER (own prefix) and ADMIN with normalized output key", async () => {
    const { service, enqueued } = createService();

    const sellerRes = await service.enqueueOptimization(
      { objectKey: "uploads/products/seller-1/food.jpg", contentType: "image/jpeg" },
      { userId: "seller-1", role: "SELLER" },
    );

    assert.equal(sellerRes.status, "QUEUED");
    assert.equal(sellerRes.jobId, "opt-job-1");
    assert.equal(sellerRes.optimizedKey, "optimized/products/seller-1/food.webp");
    assert.equal(
      sellerRes.optimizedPublicUrl,
      "https://media.petshelf.in/optimized/products/seller-1/food.webp",
    );
    assert.equal(enqueued.length, 1);

    const adminRes = await service.enqueueOptimization(
      { objectKey: "uploads/products/seller-2/toy.png", contentType: "image/png" },
      { userId: "admin-1", role: "ADMIN" },
    );
    assert.equal(adminRes.status, "QUEUED");
    assert.equal(enqueued.length, 2);
  });

  it("blocks SELLER from optimizing another seller's product image", async () => {
    const { service } = createService();

    await assert.rejects(
      () =>
        service.enqueueOptimization(
          { objectKey: "uploads/products/seller-2/food.jpg", contentType: "image/jpeg" },
          { userId: "seller-1", role: "SELLER" },
        ),
      ForbiddenException,
    );
  });

  it("throws 401 when unauthenticated and 403 for CUSTOMER", async () => {
    const { service } = createService();

    await assert.rejects(
      () =>
        service.enqueueOptimization(
          { objectKey: "uploads/products/seller-1/food.jpg", contentType: "image/jpeg" },
          {},
        ),
      UnauthorizedException,
    );

    await assert.rejects(
      () =>
        service.enqueueOptimization(
          { objectKey: "uploads/products/cust-1/food.jpg", contentType: "image/jpeg" },
          { userId: "cust-1", role: "CUSTOMER" },
        ),
      ForbiddenException,
    );
  });

  it("rejects private kyc/ keys and path traversal keys", async () => {
    const { service } = createService();
    const seller = { userId: "seller-1", role: "SELLER" };

    await assert.rejects(
      () =>
        service.enqueueOptimization(
          { objectKey: "kyc/seller-1/pan.jpg", contentType: "image/jpeg" },
          seller,
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.enqueueOptimization(
          { objectKey: "uploads/products/seller-1/../secret.jpg", contentType: "image/jpeg" },
          seller,
        ),
      BadRequestException,
    );
  });
});
