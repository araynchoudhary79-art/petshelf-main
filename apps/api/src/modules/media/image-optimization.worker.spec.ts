import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { type Queue, type Worker } from "bullmq";
import { ImageOptimizationProcessor } from "./image-optimization.processor.js";
import {
  type ImageOptimizationJobData,
  type ImageOptimizationResult,
} from "./image-optimization.types.js";
import {
  ImageOptimizationQueueService,
  ImageOptimizationWorker,
} from "./image-optimization.worker.js";
import { type MediaStorageService } from "./media-storage.service.js";

describe("ImageOptimizationQueueService", () => {
  it("validates payload and enqueues job on BullMQ Queue", async () => {
    const added: Array<{ name: string; data: ImageOptimizationJobData }> = [];
    let closed = false;
    const mockQueue = {
      add: async (name: string, data: ImageOptimizationJobData) => {
        added.push({ name, data });
        return { id: "job-42" };
      },
      close: async () => {
        closed = true;
      },
    } as unknown as Queue<ImageOptimizationJobData, ImageOptimizationResult>;

    const service = new ImageOptimizationQueueService();
    service.setQueueForTesting(mockQueue);

    const result = await service.enqueue({
      sourceKey: "uploads/products/cat-toy.png",
      contentType: "image/png",
    });

    assert.equal(result.jobId, "job-42");
    assert.equal(added.length, 1);
    assert.equal(added[0]?.name, "optimize-webp");
    assert.equal(added[0]?.data.maxWidth, 1600);

    await service.onModuleDestroy();
    assert.equal(closed, true);
  });

  it("rejects invalid enqueue payload before calling queue.add", async () => {
    const service = new ImageOptimizationQueueService();
    await assert.rejects(
      () =>
        service.enqueue({
          sourceKey: "../etc/passwd",
          contentType: "image/jpeg",
        }),
      /Invalid image optimization enqueue payload/,
    );
  });

  it("returns deterministic test-job-* when NODE_ENV=test and queue is uninitialized", async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    try {
      const service = new ImageOptimizationQueueService();
      const result = await service.enqueue({
        sourceKey: "uploads/products/test.jpg",
        contentType: "image/jpeg",
      });
      assert.match(result.jobId ?? "", /^test-job-[0-9a-f-]{36}$/i);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("throws ServiceUnavailableException (503) outside test when queue is uninitialized", async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const service = new ImageOptimizationQueueService();
      await assert.rejects(
        () =>
          service.enqueue({
            sourceKey: "uploads/products/test.jpg",
            contentType: "image/jpeg",
          }),
        ServiceUnavailableException,
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});

describe("ImageOptimizationWorker", () => {
  it("delegates job execution to ImageOptimizationProcessor and closes cleanly", async () => {
    const storage = {
      getObject: async () => Buffer.from("raw"),
      uploadObject: async () => ({
        bucket: "petshelf-product-media",
        key: "optimized/products/item.webp",
        etag: '"e1"',
        publicUrl: "https://media.petshelf.in/optimized/products/item.webp",
      }),
    } as unknown as MediaStorageService;

    const processor = new ImageOptimizationProcessor(storage, async () => Buffer.from("webp"));
    const worker = new ImageOptimizationWorker(processor);

    let workerClosed = false;
    worker.setWorkerForTesting({
      close: async () => {
        workerClosed = true;
      },
    } as unknown as Worker<ImageOptimizationJobData, ImageOptimizationResult>);

    const result = await worker.handleJob({
      id: "job-7",
      data: {
        sourceKey: "uploads/products/item.jpg",
        contentType: "image/jpeg",
        maxWidth: 1600,
        quality: 82,
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    assert.equal(result.outputKey, "optimized/products/item.webp");
    await worker.onModuleDestroy();
    assert.equal(workerClosed, true);
  });

  it("invokes dead-letter handler on final failed attempt", async () => {
    const storage = {
      getObject: async () => Buffer.from("raw"),
      uploadObject: async () => {
        throw new Error("should not upload");
      },
    } as unknown as MediaStorageService;

    let deadLetterCalled = false;
    const processor = new ImageOptimizationProcessor(
      storage,
      async () => {
        throw new Error("decode failed");
      },
      () => {
        deadLetterCalled = true;
      },
    );

    const worker = new ImageOptimizationWorker(processor);
    await assert.rejects(
      () =>
        worker.handleJob({
          id: "job-final",
          data: {
            sourceKey: "uploads/products/bad.jpg",
            contentType: "image/jpeg",
            maxWidth: 1600,
            quality: 82,
          },
          attemptsMade: 2,
          opts: { attempts: 3 },
        }),
      /decode failed/,
    );
    assert.equal(deadLetterCalled, true);
  });
});
