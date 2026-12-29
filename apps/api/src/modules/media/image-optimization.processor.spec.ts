import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ImageOptimizationProcessor, buildOptimizedKey } from "./image-optimization.processor.js";
import type { MediaStorageService } from "./media-storage.service.js";
import type { UploadObjectInput } from "./media.types.js";

describe("ImageOptimizationProcessor", () => {
  it("builds immutable WebP optimized key from uploads/products path", () => {
    assert.equal(
      buildOptimizedKey("uploads/products/seller-1/raw-photo.jpg"),
      "optimized/products/seller-1/raw-photo.webp",
    );
  });

  it("transforms image to WebP and uploads to public bucket", async () => {
    const uploaded: UploadObjectInput[] = [];
    const storage = {
      getObject: async () => Buffer.from("raw-jpeg-bytes"),
      uploadObject: async (input: UploadObjectInput) => {
        uploaded.push(input);
        return {
          bucket: "petshelf-public",
          key: input.key,
          publicUrl: `https://cdn.petshelf.in/${input.key}`,
        };
      },
    } as unknown as MediaStorageService;

    const processor = new ImageOptimizationProcessor(storage, async () =>
      Buffer.from("webp-bytes"),
    );

    const result = await processor.processJob({
      sourceKey: "uploads/products/seller-1/photo.png",
      contentType: "image/png",
      maxWidth: 1200,
      quality: 80,
    });

    assert.equal(result.outputKey, "optimized/products/seller-1/photo.webp");
    assert.equal(uploaded[0]?.contentType, "image/webp");
    assert.equal(uploaded[0]?.bucket, "public");
    assert.equal(
      result.publicUrl,
      "https://cdn.petshelf.in/optimized/products/seller-1/photo.webp",
    );
  });

  it("triggers dead-letter handler on final failed attempt", async () => {
    const deadLetters: Array<{ sourceKey: string; attempt: number; maxAttempts: number }> = [];
    const storage = {
      getObject: async () => {
        throw new Error("R2 fetch timeout");
      },
    } as unknown as MediaStorageService;

    const processor = new ImageOptimizationProcessor(storage, undefined, (evt) => {
      deadLetters.push({
        sourceKey: evt.sourceKey,
        attempt: evt.attempt,
        maxAttempts: evt.maxAttempts,
      });
    });

    await assert.rejects(() =>
      processor.processJob(
        { sourceKey: "uploads/products/seller-1/bad.jpg", contentType: "image/jpeg" },
        { attempt: 3, maxAttempts: 3, jobId: "job-1" },
      ),
    );
    assert.deepEqual(deadLetters, [
      { sourceKey: "uploads/products/seller-1/bad.jpg", attempt: 3, maxAttempts: 3 },
    ]);
  });
});
