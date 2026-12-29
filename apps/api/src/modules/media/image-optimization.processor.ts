import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import {
  imageOptimizationJobSchema,
  type DeadLetterHandler,
  type ImageOptimizationResult,
  type ImageTransformer,
} from "./image-optimization.types.js";
import { MediaStorageService } from "./media-storage.service.js";

export const MEDIA_IMAGE_TRANSFORMER = Symbol("MEDIA_IMAGE_TRANSFORMER");
export const MEDIA_DEAD_LETTER_HANDLER = Symbol("MEDIA_DEAD_LETTER_HANDLER");

/**
 * Default sharp transformer:
 * - auto-rotates based on EXIF orientation
 * - strips EXIF metadata (sharp omits metadata by default)
 * - resizes down to maxWidth without enlarging smaller images
 * - encodes to WebP
 */
async function defaultSharpTransformer(
  input: Buffer,
  options: { maxWidth: number; quality: number },
): Promise<Buffer> {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default;
  return sharp(input)
    .rotate()
    .resize({ width: options.maxWidth, withoutEnlargement: true })
    .webp({ quality: options.quality })
    .toBuffer();
}

export function buildOptimizedKey(sourceKey: string): string {
  const normalized = sourceKey.replace(/^\/+/, "").replace(/^uploads\//, "");
  const withoutExt = normalized.replace(/\.[^./]+$/, "");
  return `optimized/${withoutExt}.webp`;
}

@Injectable()
export class ImageOptimizationProcessor {
  private readonly logger = new Logger(ImageOptimizationProcessor.name);
  private readonly transformer: ImageTransformer;
  private readonly onDeadLetter: DeadLetterHandler | undefined;

  constructor(
    private readonly storageService: MediaStorageService,
    @Optional() @Inject(MEDIA_IMAGE_TRANSFORMER) transformer?: ImageTransformer,
    @Optional() @Inject(MEDIA_DEAD_LETTER_HANDLER) onDeadLetter?: DeadLetterHandler,
  ) {
    this.transformer = transformer ?? defaultSharpTransformer;
    this.onDeadLetter = onDeadLetter;
  }

  async processJob(
    rawData: unknown,
    meta: { attempt?: number; maxAttempts?: number; jobId?: string | undefined } = {},
  ): Promise<ImageOptimizationResult> {
    const attempt = meta.attempt ?? 1;
    const maxAttempts = meta.maxAttempts ?? 3;

    const parsed = imageOptimizationJobSchema.safeParse(rawData);
    if (!parsed.success) {
      throw new Error(
        `Invalid image optimization job payload: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }

    const job = parsed.data;
    const outputKey = job.outputKey ?? buildOptimizedKey(job.sourceKey);

    try {
      const rawBuffer = await this.storageService.getObject("public", job.sourceKey);
      const webpBuffer = await this.transformer(rawBuffer, {
        maxWidth: job.maxWidth,
        quality: job.quality,
      });

      const uploaded = await this.storageService.uploadObject({
        bucket: "public",
        key: outputKey,
        body: webpBuffer,
        contentType: "image/webp",
        cacheControl: "public, max-age=31536000, immutable",
      });

      this.logger.log(
        `Optimized ${job.sourceKey} -> ${outputKey} (${rawBuffer.length}B -> ${webpBuffer.length}B)`,
      );

      return {
        sourceKey: job.sourceKey,
        outputKey,
        inputBytes: rawBuffer.length,
        outputBytes: webpBuffer.length,
        publicUrl: uploaded.publicUrl,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.logger.error(
        `Image optimization failed for ${job.sourceKey} (attempt ${attempt}/${maxAttempts}): ${error.message}`,
      );

      if (attempt >= maxAttempts && this.onDeadLetter) {
        await this.onDeadLetter({
          jobId: meta.jobId,
          sourceKey: job.sourceKey,
          attempt,
          maxAttempts,
          error,
        });
      }

      throw error;
    }
  }
}
