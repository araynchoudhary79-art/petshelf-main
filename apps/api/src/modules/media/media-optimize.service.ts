import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { z } from "zod";
import { buildOptimizedKey } from "./image-optimization.processor.js";
import { ImageOptimizationQueueService } from "./image-optimization.worker.js";
import { ALLOWED_IMAGE_MIME_TYPES } from "./media-presign.dto.js";
import { MediaStorageService } from "./media-storage.service.js";

export const mediaOptimizeRequestSchema = z
  .object({
    objectKey: z
      .string()
      .trim()
      .min(1, "objectKey is required")
      .refine((k) => !k.startsWith("/"), "objectKey must not start with '/'")
      .refine(
        (k) => !k.includes("..") && !k.includes("\0"),
        "objectKey must not contain path traversal",
      )
      .refine(
        (k) => k.startsWith("uploads/products/"),
        "objectKey must reside under 'uploads/products/'",
      ),
    contentType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
    productId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{1,64}$/)
      .optional(),
  })
  .strip();

export type MediaOptimizeRequest = z.infer<typeof mediaOptimizeRequestSchema>;

export interface MediaOptimizeActor {
  userId?: string | undefined;
  role?: string | undefined;
}

export interface MediaOptimizeResponse {
  jobId: string | undefined;
  sourceKey: string;
  optimizedKey: string;
  optimizedPublicUrl: string | null;
  status: "QUEUED";
}

@Injectable()
export class MediaOptimizeService {
  constructor(
    private readonly queueService: ImageOptimizationQueueService,
    private readonly storageService: MediaStorageService,
  ) {}

  private assertSellerOrAdmin(actor: MediaOptimizeActor): void {
    if (!actor.userId || !actor.role) {
      throw new UnauthorizedException("Authentication required to optimize product media.");
    }
    if (actor.role !== "SELLER" && actor.role !== "ADMIN") {
      throw new ForbiddenException("SELLER or ADMIN role required to optimize product media.");
    }
  }

  async enqueueOptimization(
    rawInput: unknown,
    actor: MediaOptimizeActor,
  ): Promise<MediaOptimizeResponse> {
    this.assertSellerOrAdmin(actor);

    const parsed = mediaOptimizeRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Invalid media optimization request",
        issues: parsed.error.issues,
      });
    }

    const { objectKey, contentType } = parsed.data;
    if (actor.role === "SELLER") {
      const safeUserId = actor.userId!.replace(/[^a-zA-Z0-9_-]/g, "");
      if (!objectKey.startsWith(`uploads/products/${safeUserId}/`)) {
        throw new ForbiddenException({
          code: "FORBIDDEN_MEDIA_OWNER",
          message:
            "Sellers can only optimize product images uploaded under their own userId prefix.",
        });
      }
    }

    const optimizedKey = buildOptimizedKey(objectKey);
    const optimizedPublicUrl = this.storageService.getPublicUrl(optimizedKey);

    const { jobId } = await this.queueService.enqueue({
      sourceKey: objectKey,
      outputKey: optimizedKey,
      contentType,
    });

    return {
      jobId,
      sourceKey: objectKey,
      optimizedKey,
      optimizedPublicUrl,
      status: "QUEUED",
    };
  }
}
