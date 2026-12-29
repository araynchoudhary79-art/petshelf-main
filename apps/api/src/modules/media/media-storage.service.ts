import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Inject, Injectable, Optional } from "@nestjs/common";
import type {
  MediaBucket,
  MediaHealthStatus,
  MediaStorageConfig,
  UploadObjectInput,
  UploadObjectResult,
} from "./media.types.js";

export const MEDIA_STORAGE_CONFIG = Symbol("MEDIA_STORAGE_CONFIG");
export const MEDIA_S3_CLIENT = Symbol("MEDIA_S3_CLIENT");

function normalizeSafeKey(key: string): string {
  const normalized = key.replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.includes("\0")) {
    throw new Error(`Unsafe storage object key: "${key}"`);
  }
  return normalized;
}

@Injectable()
export class MediaStorageService {
  private readonly client: S3Client;

  constructor(
    @Inject(MEDIA_STORAGE_CONFIG) private readonly config: MediaStorageConfig,
    @Optional() @Inject(MEDIA_S3_CLIENT) client?: S3Client,
  ) {
    this.client =
      client ??
      new S3Client({
        endpoint: config.endpoint,
        region: config.region,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  resolveBucketName(bucket: MediaBucket): string {
    return bucket === "public" ? this.config.publicBucket : this.config.privateBucket;
  }

  getPublicUrl(key: string): string | null {
    if (!this.config.publicBaseUrl) {
      return null;
    }
    const normalizedKey = normalizeSafeKey(key);
    return `${this.config.publicBaseUrl}/${normalizedKey}`;
  }

  async uploadObject(input: UploadObjectInput): Promise<UploadObjectResult> {
    const bucketName = this.resolveBucketName(input.bucket);
    const key = normalizeSafeKey(input.key);

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: input.body,
      ContentType: input.contentType,
      CacheControl:
        input.cacheControl ??
        (input.bucket === "public" ? "public, max-age=31536000, immutable" : "private, no-store"),
      Metadata: input.metadata,
    });

    const response = await this.client.send(command);

    return {
      bucket: bucketName,
      key,
      etag: response.ETag,
      publicUrl: input.bucket === "public" ? this.getPublicUrl(key) : null,
    };
  }

  async getObject(bucket: MediaBucket, key: string): Promise<Buffer> {
    const bucketName = this.resolveBucketName(bucket);
    const normalizedKey = normalizeSafeKey(key);

    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucketName,
        Key: normalizedKey,
      }),
    );

    if (!response.Body) {
      throw new Error(`Object body is empty: ${bucketName}/${normalizedKey}`);
    }

    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteObject(bucket: MediaBucket, key: string): Promise<void> {
    const bucketName = this.resolveBucketName(bucket);
    const normalizedKey = normalizeSafeKey(key);

    await this.client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: normalizedKey,
      }),
    );
  }

  async checkHealth(): Promise<MediaHealthStatus> {
    const checkBucket = async (name: string): Promise<boolean> => {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: name }));
        return true;
      } catch {
        return false;
      }
    };

    const [publicReachable, privateReachable] = await Promise.all([
      checkBucket(this.config.publicBucket),
      checkBucket(this.config.privateBucket),
    ]);

    const healthy = publicReachable && privateReachable;

    return {
      healthy,
      publicBucket: { name: this.config.publicBucket, reachable: publicReachable },
      privateBucket: { name: this.config.privateBucket, reachable: privateReachable },
      ...(healthy ? {} : { error: "One or more R2/MinIO buckets are unreachable" }),
    };
  }
}
