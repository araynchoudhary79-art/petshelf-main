import { z } from "zod";
import { ALLOWED_IMAGE_MIME_TYPES } from "./media-presign.dto.js";

export const IMAGE_OPTIMIZATION_QUEUE = "media-image-optimization";
export const IMAGE_OPTIMIZATION_MAX_ATTEMPTS = 3;
export const IMAGE_OPTIMIZATION_BACKOFF_MS = 2000;

export const imageOptimizationJobSchema = z.object({
  sourceKey: z
    .string()
    .trim()
    .min(1)
    .refine(
      (k) => !k.includes("..") && !k.includes("\0"),
      "Object key must not contain path traversal",
    ),
  outputKey: z
    .string()
    .trim()
    .min(1)
    .refine(
      (k) => !k.includes("..") && !k.includes("\0"),
      "Output key must not contain path traversal",
    )
    .optional(),
  contentType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  maxWidth: z.number().int().min(100).max(4096).default(1600),
  quality: z.number().int().min(40).max(95).default(82),
});

export type ImageOptimizationJobData = z.infer<typeof imageOptimizationJobSchema>;

export interface ImageOptimizationResult {
  sourceKey: string;
  outputKey: string;
  inputBytes: number;
  outputBytes: number;
  publicUrl: string | null;
}

export type ImageTransformer = (
  input: Buffer,
  options: { maxWidth: number; quality: number },
) => Promise<Buffer>;

export interface DeadLetterEvent {
  jobId?: string | undefined;
  sourceKey: string;
  attempt: number;
  maxAttempts: number;
  error: Error;
}

export type DeadLetterHandler = (event: DeadLetterEvent) => void | Promise<void>;
