import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { z } from "zod";
import { KycDocKeySchema } from "../sellers/dto/seller-portal.openapi.dto.js";

export const PRESIGN_UPLOAD_EXPIRES_IN_SECONDS = 300; // 5 minutes
export const KYC_VIEW_EXPIRES_IN_SECONDS = 60; // 60 seconds (Admin-only private KYC viewer)
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_KYC_BYTES = 10 * 1024 * 1024; // 10 MB

export const MEDIA_PURPOSES = ["PRODUCT_IMAGE", "KYC_DOCUMENT", "RETURN_PROOF"] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_KYC_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;

export const MIME_EXTENSION_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const PresignMediaRequestSchema = z
  .object({
    purpose: z.enum(MEDIA_PURPOSES),
    contentType: z.string().trim().min(1),
    sizeBytes: z.number().int().positive(),
  })
  .strip()
  .superRefine((data, ctx) => {
    if (data.purpose === "PRODUCT_IMAGE" || data.purpose === "RETURN_PROOF") {
      if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(data.contentType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["contentType"],
          message: `Unsupported image MIME type. Allowed: ${ALLOWED_IMAGE_MIME_TYPES.join(", ")}`,
        });
      }
      if (data.sizeBytes > MAX_IMAGE_BYTES) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sizeBytes"],
          message: `Image exceeds max size of ${MAX_IMAGE_BYTES} bytes (5 MB)`,
        });
      }
      return;
    }

    if (!(ALLOWED_KYC_MIME_TYPES as readonly string[]).includes(data.contentType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contentType"],
        message: `Unsupported KYC MIME type. Allowed: ${ALLOWED_KYC_MIME_TYPES.join(", ")}`,
      });
    }
    if (data.sizeBytes > MAX_KYC_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sizeBytes"],
        message: `KYC document exceeds max size of ${MAX_KYC_BYTES} bytes (10 MB)`,
      });
    }
  });

export type PresignMediaRequest = z.infer<typeof PresignMediaRequestSchema>;

export const KycPresignViewRequestSchema = z
  .object({
    key: KycDocKeySchema,
  })
  .strip();

export type KycPresignViewRequest = z.infer<typeof KycPresignViewRequestSchema>;

export interface PresignMediaResponse {
  uploadUrl: string;
  objectKey: string;
  bucket: string;
  expiresInSeconds: number;
  publicUrl: string | null;
}

export interface KycPresignViewResponse {
  viewUrl: string;
  objectKey: string;
  bucket: string;
  expiresInSeconds: number;
}

export class PresignMediaRequestDto {
  @ApiProperty({ enum: [...MEDIA_PURPOSES], example: "KYC_DOCUMENT" })
  purpose!: MediaPurpose;

  @ApiProperty({ example: "application/pdf" })
  contentType!: string;

  @ApiProperty({ example: 524288, description: "Max 5MB for images, 10MB for KYC documents" })
  sizeBytes!: number;
}

export class PresignMediaResponseDto implements PresignMediaResponse {
  @ApiProperty({ example: "https://r2.example.com/..." })
  uploadUrl!: string;

  @ApiProperty({ example: "kyc/11111111-1111-4111-8111-111111111111/uuid.pdf" })
  objectKey!: string;

  @ApiProperty({ example: "petshelf-private-prod" })
  bucket!: string;

  @ApiProperty({ example: 300 })
  expiresInSeconds!: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  publicUrl!: string | null;
}

export class KycPresignViewRequestDto {
  @ApiProperty({ example: "kyc/11111111-1111-4111-8111-111111111111/document.pdf" })
  key!: string;
}

export class KycPresignViewResponseDto implements KycPresignViewResponse {
  @ApiProperty({ example: "https://r2.example.com/..." })
  viewUrl!: string;

  @ApiProperty({ example: "kyc/11111111-1111-4111-8111-111111111111/document.pdf" })
  objectKey!: string;

  @ApiProperty({ example: "petshelf-private-prod" })
  bucket!: string;

  @ApiProperty({ example: 60 })
  expiresInSeconds!: number;
}
