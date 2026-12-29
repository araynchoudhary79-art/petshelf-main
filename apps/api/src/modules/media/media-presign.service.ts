import { randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from "@nestjs/common";
import type { UserRole } from "@petshelf/shared-types";
import { AuditLogService } from "../audit/audit-log.service.js";
import { KycDocKeySchema } from "../sellers/dto/seller-portal.openapi.dto.js";
import {
  KYC_VIEW_EXPIRES_IN_SECONDS,
  MIME_EXTENSION_MAP,
  PRESIGN_UPLOAD_EXPIRES_IN_SECONDS,
  PresignMediaRequestSchema,
  type KycPresignViewResponse,
  type MediaPurpose,
  type PresignMediaRequest,
  type PresignMediaResponse,
} from "./media-presign.dto.js";
import {
  MEDIA_S3_CLIENT,
  MEDIA_STORAGE_CONFIG,
  MediaStorageService,
} from "./media-storage.service.js";
import type { MediaBucket, MediaStorageConfig } from "./media.types.js";

export type PutUrlSigner = (
  client: S3Client,
  command: PutObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export type GetUrlSigner = (
  client: S3Client,
  command: GetObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export const MEDIA_PUT_URL_SIGNER = Symbol("MEDIA_PUT_URL_SIGNER");
export const MEDIA_GET_URL_SIGNER = Symbol("MEDIA_GET_URL_SIGNER");

const ALLOWED_ROLES_BY_PURPOSE: Record<MediaPurpose, readonly UserRole[]> = {
  PRODUCT_IMAGE: ["SELLER", "ADMIN"],
  KYC_DOCUMENT: ["SELLER", "ADMIN"],
  RETURN_PROOF: ["CUSTOMER", "ADMIN"],
};

async function defaultSignPutUrl(
  client: S3Client,
  command: PutObjectCommand,
  options: { expiresIn: number },
): Promise<string> {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  return getSignedUrl(client, command, options);
}

async function defaultSignGetUrl(
  client: S3Client,
  command: GetObjectCommand,
  options: { expiresIn: number },
): Promise<string> {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  return getSignedUrl(client, command, options);
}

@Injectable()
export class MediaPresignService {
  private readonly client: S3Client;
  private readonly signPutUrl: PutUrlSigner;
  private readonly signGetUrl: GetUrlSigner;

  constructor(
    @Inject(MEDIA_STORAGE_CONFIG) config: MediaStorageConfig,
    private readonly storageService: MediaStorageService,
    private readonly auditLogService: AuditLogService,
    @Optional() @Inject(MEDIA_S3_CLIENT) client?: S3Client,
    @Optional() @Inject(MEDIA_PUT_URL_SIGNER) signPutUrl?: PutUrlSigner,
    @Optional() @Inject(MEDIA_GET_URL_SIGNER) signGetUrl?: GetUrlSigner,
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
    this.signPutUrl = signPutUrl ?? defaultSignPutUrl;
    this.signGetUrl = signGetUrl ?? defaultSignGetUrl;
  }

  buildObjectKey(purpose: MediaPurpose, contentType: string, actorUserId: string): string {
    const ext = MIME_EXTENSION_MAP[contentType] ?? "bin";
    const safeActorId = actorUserId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeActorId) {
      throw new BadRequestException({
        code: "INVALID_ACTOR_ID",
        message: "Authenticated user ID is invalid for object key scoping",
      });
    }

    const prefix =
      purpose === "PRODUCT_IMAGE"
        ? "uploads/products"
        : purpose === "RETURN_PROOF"
          ? "uploads/returns"
          : "kyc";
    return `${prefix}/${safeActorId}/${randomUUID()}.${ext}`;
  }

  async createPresignedUpload(
    rawInput: PresignMediaRequest,
    actor: { userId: string; role: UserRole },
  ): Promise<PresignMediaResponse> {
    const parsed = PresignMediaRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Invalid media presign request",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          issue: issue.message,
        })),
      });
    }

    const input = parsed.data;
    const allowedRoles = ALLOWED_ROLES_BY_PURPOSE[input.purpose];
    if (!allowedRoles.includes(actor.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN_MEDIA_PURPOSE",
        message: `Role ${actor.role} is not permitted to presign ${input.purpose} uploads`,
      });
    }

    const targetBucket: MediaBucket = input.purpose === "PRODUCT_IMAGE" ? "public" : "private";
    const bucketName = this.storageService.resolveBucketName(targetBucket);
    const objectKey = this.buildObjectKey(input.purpose, input.contentType, actor.userId);

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: input.contentType,
      ContentLength: input.sizeBytes,
    });

    const uploadUrl = await this.signPutUrl(this.client, command, {
      expiresIn: PRESIGN_UPLOAD_EXPIRES_IN_SECONDS,
    });

    return {
      uploadUrl,
      objectKey,
      bucket: bucketName,
      expiresInSeconds: PRESIGN_UPLOAD_EXPIRES_IN_SECONDS,
      publicUrl: targetBucket === "public" ? this.storageService.getPublicUrl(objectKey) : null,
    };
  }

  /**
   * Generates a strictly scoped 60-second presigned GET URL against the PRIVATE
   * R2 KYC bucket for ADMIN review, and records an immutable AuditLog entry
   * before returning the URL (fails closed if audit logging fails).
   */
  async createKycViewUrl(
    rawKey: string,
    actor: { userId: string; role: UserRole },
    ipAddress: string | null,
  ): Promise<KycPresignViewResponse> {
    if (actor.role !== "ADMIN") {
      throw new ForbiddenException({
        code: "FORBIDDEN_ROLE",
        message: "Only admins can generate KYC document view URLs",
      });
    }

    const parsedKey = KycDocKeySchema.safeParse(rawKey);
    if (!parsedKey.success) {
      throw new BadRequestException({
        code: "INVALID_KYC_OBJECT_KEY",
        message: parsedKey.error.issues[0]?.message ?? "Invalid KYC document key",
      });
    }

    const validatedKey = parsedKey.data;
    const bucketName = this.storageService.resolveBucketName("private");
    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: validatedKey,
    });

    const viewUrl = await this.signGetUrl(this.client, command, {
      expiresIn: KYC_VIEW_EXPIRES_IN_SECONDS,
    });

    await this.auditLogService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "ADMIN_VIEW_KYC_DOCUMENT",
      entityType: "KYC_DOCUMENT",
      entityId: validatedKey,
      metadata: {
        bucket: bucketName,
        expiresInSeconds: KYC_VIEW_EXPIRES_IN_SECONDS,
      },
      ipAddress,
    });

    return {
      viewUrl,
      objectKey: validatedKey,
      bucket: bucketName,
      expiresInSeconds: KYC_VIEW_EXPIRES_IN_SECONDS,
    };
  }
}
