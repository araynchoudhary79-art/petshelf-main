import { z } from "zod";
import { apiClient } from "./api-client";

export const RETURN_REASONS = [
  "DAMAGED_ITEM",
  "EXPIRED_PRODUCT",
  "WRONG_ITEM",
  "MISSING_ITEM",
  "OTHER",
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_OPTIONS: Array<{ value: ReturnReason; label: string }> = [
  { value: "DAMAGED_ITEM", label: "Damaged item" },
  { value: "EXPIRED_PRODUCT", label: "Expired product" },
  { value: "WRONG_ITEM", label: "Wrong item received" },
  { value: "MISSING_ITEM", label: "Missing item" },
  { value: "OTHER", label: "Other issue" },
];

export const ALLOWED_RETURN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_RETURN_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_RETURN_PHOTOS = 3;

export function validateReturnPhoto(file: File): string | null {
  if (
    !ALLOWED_RETURN_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_RETURN_IMAGE_TYPES)[number])
  ) {
    return "Only JPG, PNG, or WebP images are allowed.";
  }
  if (file.size > MAX_RETURN_PHOTO_BYTES) {
    return "Each photo must be 5 MB or smaller.";
  }
  return null;
}

export const ReturnRequestFormSchema = z.object({
  reason: z.enum(RETURN_REASONS),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the issue in at least 10 characters")
    .max(1000, "Description must be under 1000 characters"),
  photoUrls: z.array(z.string()).max(MAX_RETURN_PHOTOS).optional(),
});

export type ReturnRequestFormInput = z.infer<typeof ReturnRequestFormSchema>;

export function requestReturnPhotoUpload(params: {
  fileName: string;
  contentType: string;
}): Promise<{ uploadUrl: string; fileUrl: string }> {
  return apiClient.post<{ uploadUrl: string; fileUrl: string }>(
    "/api/v1/returns/upload-url",
    params,
  );
}

export function createReturnRequest(params: {
  orderId: string;
  subOrderId: string;
  reason: ReturnReason;
  description: string;
  photoUrls?: string[];
}): Promise<{ id: string; status: string }> {
  return apiClient.post<{ id: string; status: string }>(
    `/api/v1/orders/${encodeURIComponent(params.orderId)}/sub-orders/${encodeURIComponent(params.subOrderId)}/returns`,
    {
      reason: params.reason,
      description: params.description,
      ...(params.photoUrls && params.photoUrls.length > 0 ? { photoUrls: params.photoUrls } : {}),
    },
  );
}
