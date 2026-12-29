export type MediaBucket = "public" | "private";

export interface MediaStorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
  publicBaseUrl?: string | undefined;
  forcePathStyle: boolean;
}

export interface UploadObjectInput {
  bucket: MediaBucket;
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  cacheControl?: string | undefined;
  metadata?: Record<string, string> | undefined;
}

export interface UploadObjectResult {
  bucket: string;
  key: string;
  etag?: string | undefined;
  publicUrl: string | null;
}

export interface MediaHealthStatus {
  healthy: boolean;
  publicBucket: { name: string; reachable: boolean };
  privateBucket: { name: string; reachable: boolean };
  error?: string | undefined;
}
