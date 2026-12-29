import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { loadMediaStorageConfig } from "./media.config.js";
import { MediaStorageService } from "./media-storage.service.js";
import { type MediaStorageConfig } from "./media.types.js";

const baseConfig: MediaStorageConfig = {
  endpoint: "http://localhost:9000",
  region: "auto",
  accessKeyId: "test-key",
  secretAccessKey: "test-secret",
  publicBucket: "petshelf-product-media",
  privateBucket: "petshelf-seller-kyc",
  publicBaseUrl: "http://localhost:9000/petshelf-product-media",
  forcePathStyle: true,
};

function createMockClient(handler: (command: unknown) => Promise<unknown>): {
  client: S3Client;
  calls: unknown[];
} {
  const calls: unknown[] = [];
  const client = {
    send: async (command: unknown) => {
      calls.push(command);
      return handler(command);
    },
  } as unknown as S3Client;

  return { client, calls };
}

describe("loadMediaStorageConfig", () => {
  it("maps EnvConfigService R2 getters cleanly into MediaStorageConfig", () => {
    const config = loadMediaStorageConfig({
      r2Endpoint: "http://localhost:9000",
      r2Region: "auto",
      r2AccessKeyId: "minio",
      r2SecretAccessKey: "secret",
      r2BucketPublic: "petshelf-public-dev",
      r2BucketPrivate: "petshelf-private-dev",
      r2PublicBaseUrl: "http://localhost:9000/petshelf-public-dev",
      r2ForcePathStyle: true,
    } as unknown as EnvConfigService);

    assert.equal(config.region, "auto");
    assert.equal(config.forcePathStyle, true);
    assert.equal(config.publicBaseUrl, "http://localhost:9000/petshelf-public-dev");
    assert.equal(config.privateBucket, "petshelf-private-dev");
  });
});

describe("MediaStorageService", () => {
  it("uploads public media to the public bucket and returns publicUrl", async () => {
    const { client, calls } = createMockClient(async () => ({ ETag: '"etag-123"' }));
    const service = new MediaStorageService(baseConfig, client);

    const result = await service.uploadObject({
      bucket: "public",
      key: "/products/dog-food.webp",
      body: Buffer.from("image-bytes"),
      contentType: "image/webp",
    });

    assert.equal(calls.length, 1);
    assert.ok(calls[0] instanceof PutObjectCommand);
    assert.equal(calls[0].input.Bucket, "petshelf-product-media");
    assert.equal(calls[0].input.Key, "products/dog-food.webp");
    assert.equal(result.etag, '"etag-123"');
    assert.equal(
      result.publicUrl,
      "http://localhost:9000/petshelf-product-media/products/dog-food.webp",
    );
  });

  it("uploads private KYC documents to the private bucket with no publicUrl", async () => {
    const { client, calls } = createMockClient(async () => ({ ETag: '"kyc-etag"' }));
    const service = new MediaStorageService(baseConfig, client);

    const result = await service.uploadObject({
      bucket: "private",
      key: "sellers/42/pan.pdf",
      body: Buffer.from("pdf-bytes"),
      contentType: "application/pdf",
    });

    assert.ok(calls[0] instanceof PutObjectCommand);
    assert.equal(calls[0].input.Bucket, "petshelf-seller-kyc");
    assert.equal(calls[0].input.CacheControl, "private, no-store");
    assert.equal(result.publicUrl, null);
  });

  it("deletes objects from the selected bucket", async () => {
    const { client, calls } = createMockClient(async () => ({}));
    const service = new MediaStorageService(baseConfig, client);

    await service.deleteObject("private", "/sellers/42/pan.pdf");

    assert.equal(calls.length, 1);
    assert.ok(calls[0] instanceof DeleteObjectCommand);
    assert.equal(calls[0].input.Bucket, "petshelf-seller-kyc");
    assert.equal(calls[0].input.Key, "sellers/42/pan.pdf");
  });

  it("reports healthy when both buckets are reachable", async () => {
    const { client, calls } = createMockClient(async () => ({}));
    const service = new MediaStorageService(baseConfig, client);

    const status = await service.checkHealth();

    assert.equal(calls.length, 2);
    assert.ok(calls[0] instanceof HeadBucketCommand);
    assert.ok(calls[1] instanceof HeadBucketCommand);
    assert.equal(status.healthy, true);
    assert.equal(status.publicBucket.reachable, true);
    assert.equal(status.privateBucket.reachable, true);
  });

  it("reports unhealthy when a bucket check fails", async () => {
    const { client } = createMockClient(async (cmd) => {
      if (cmd instanceof HeadBucketCommand && cmd.input.Bucket === "petshelf-seller-kyc") {
        throw new Error("Forbidden");
      }
      return {};
    });
    const service = new MediaStorageService(baseConfig, client);

    const status = await service.checkHealth();

    assert.equal(status.healthy, false);
    assert.equal(status.publicBucket.reachable, true);
    assert.equal(status.privateBucket.reachable, false);
    assert.ok(status.error);
  });
});
