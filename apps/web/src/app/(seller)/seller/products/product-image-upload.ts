import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PRODUCT_IMAGES = 6;

export const ALLOWED_PRODUCT_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AllowedProductImageMime = (typeof ALLOWED_PRODUCT_IMAGE_MIMES)[number];

export type ImageOptimizationStatus = "UPLOADING" | "OPTIMIZING" | "READY" | "OPTIMIZATION_FAILED";

export interface UploadedProductImage {
  objectKey: string;
  publicUrl: string;
  fileName: string;
  contentType: AllowedProductImageMime;
  isPrimary: boolean;
  sortOrder: number;
  status: ImageOptimizationStatus;
  optimizedKey?: string | undefined;
  optimizedPublicUrl?: string | undefined;
  optimizationError?: string | undefined;
}

export interface ProductImageXhrLike {
  open: (method: string, url: string) => void;
  setRequestHeader: (name: string, value: string) => void;
  send: (body: Blob) => void;
  abort: () => void;
  status: number;
  upload: {
    onprogress:
      ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
}

export interface OptimizeMediaResponse {
  jobId?: string | undefined;
  sourceKey: string;
  optimizedKey: string;
  optimizedPublicUrl: string | null;
  status: "QUEUED";
}

const API_BASE = resolveApiBaseUrl();

function unwrapEnvelope<T>(raw: unknown): T {
  if (
    raw &&
    typeof raw === "object" &&
    "data" in raw &&
    (raw as { data?: unknown }).data !== undefined
  ) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

export function validateProductImageFile(
  file: Pick<File, "type" | "size" | "name">,
  existingCount: number,
): { valid: boolean; error?: string | undefined } {
  if (existingCount >= MAX_PRODUCT_IMAGES) {
    return {
      valid: false,
      error: `Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`,
    };
  }
  if (!(ALLOWED_PRODUCT_IMAGE_MIMES as readonly string[]).includes(file.type)) {
    return {
      valid: false,
      error: `Unsupported image type (${file.type || "unknown"}). Allowed: JPEG, PNG, WebP.`,
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: "Image file is empty." };
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return {
      valid: false,
      error: `Image "${file.name}" exceeds the 5 MB limit.`,
    };
  }
  return { valid: true };
}

export function reorderProductImages(
  images: readonly UploadedProductImage[],
  fromIndex: number,
  toIndex: number,
): UploadedProductImage[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= images.length ||
    toIndex >= images.length ||
    fromIndex === toIndex
  ) {
    return images.map((img, idx) => ({ ...img, sortOrder: idx }));
  }

  const next = [...images];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) {
    return images.map((img, idx) => ({ ...img, sortOrder: idx }));
  }
  next.splice(toIndex, 0, moved);
  return next.map((img, idx) => ({ ...img, sortOrder: idx }));
}

export function removeProductImageWithPrimaryFallback(
  images: readonly UploadedProductImage[],
  objectKey: string,
): UploadedProductImage[] {
  const remaining = images
    .filter((img) => img.objectKey !== objectKey)
    .map((img, idx) => ({ ...img, sortOrder: idx }));
  if (remaining.length > 0 && !remaining.some((img) => img.isPrimary) && remaining[0]) {
    remaining[0] = { ...remaining[0], isPrimary: true };
  }
  return remaining;
}

export function hasPendingImageUploads(
  slots: ReadonlyArray<{ status: ImageOptimizationStatus; error?: string | undefined }>,
): boolean {
  return slots.some(
    (slot) => !slot.error && (slot.status === "UPLOADING" || slot.status === "OPTIMIZING"),
  );
}

export async function triggerProductImageOptimization(params: {
  objectKey: string;
  contentType: AllowedProductImageMime;
  productId?: string | undefined;
  fetchFn?: typeof fetch | undefined;
  apiBaseUrl?: string | undefined;
}): Promise<OptimizeMediaResponse> {
  const fetchImpl = params.fetchFn ?? fetch;
  const base = (params.apiBaseUrl ?? API_BASE).replace(/\/+$/, "");

  const res = await fetchImpl(`${base}/media/optimize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      objectKey: params.objectKey,
      contentType: params.contentType,
      ...(params.productId ? { productId: params.productId } : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(`Image optimization trigger failed (HTTP ${res.status}).`);
  }

  return unwrapEnvelope<OptimizeMediaResponse>(await safeReadJson(res));
}

export async function uploadProductImage(params: {
  file: File;
  existingCount: number;
  productId?: string | undefined;
  entityId?: string | undefined;
  onProgress?: ((percent: number) => void) | undefined;
  onStatusChange?: ((status: ImageOptimizationStatus) => void) | undefined;
  signal?: AbortSignal | undefined;
  fetchFn?: typeof fetch | undefined;
  createXhr?: (() => ProductImageXhrLike) | undefined;
  apiBaseUrl?: string | undefined;
}): Promise<UploadedProductImage> {
  const { file, existingCount, productId, entityId, onProgress, onStatusChange, signal } = params;
  const validation = validateProductImageFile(file, existingCount);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Invalid product image.");
  }

  if (signal?.aborted) {
    throw new Error("Image upload cancelled.");
  }

  const fetchImpl = params.fetchFn ?? fetch;
  const base = resolveApiBaseUrl(params.apiBaseUrl);

  onStatusChange?.("UPLOADING");
  const presignRes = await fetchImpl(`${base}/media/presign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      purpose: "PRODUCT_IMAGE",
      contentType: file.type,
      sizeBytes: file.size,
      ...(entityId ? { entityId } : {}),
    }),
  });

  if (!presignRes.ok) {
    throw new Error(`Failed to presign product image upload (HTTP ${presignRes.status}).`);
  }

  const presign = unwrapEnvelope<{
    uploadUrl: string;
    objectKey: string;
    publicUrl: string | null;
  }>(await safeReadJson(presignRes));

  const xhr = params.createXhr
    ? params.createXhr()
    : (new XMLHttpRequest() as unknown as ProductImageXhrLike);

  await new Promise<void>((resolve, reject) => {
    const onAbortSignal = () => xhr.abort();
    if (signal) {
      if (signal.aborted) {
        reject(new Error("Image upload cancelled."));
        return;
      }
      signal.addEventListener("abort", onAbortSignal, { once: true });
    }

    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbortSignal);
    };

    xhr.open("PUT", presign.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))));
      }
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      reject(new Error(`Product image upload failed (HTTP ${xhr.status}).`));
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error during product image upload."));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new Error("Image upload cancelled."));
    };

    xhr.send(file);
  });

  const contentType = file.type as AllowedProductImageMime;
  const fallbackPublicUrl =
    presign.publicUrl ?? presign.uploadUrl.split("?")[0] ?? presign.objectKey;

  onStatusChange?.("OPTIMIZING");
  try {
    const opt = await triggerProductImageOptimization({
      objectKey: presign.objectKey,
      contentType,
      productId,
      fetchFn: fetchImpl,
      apiBaseUrl: base,
    });
    onStatusChange?.("READY");
    return {
      objectKey: presign.objectKey,
      publicUrl: opt.optimizedPublicUrl ?? fallbackPublicUrl,
      fileName: file.name,
      contentType,
      isPrimary: existingCount === 0,
      sortOrder: existingCount,
      status: "READY",
      optimizedKey: opt.optimizedKey,
      optimizedPublicUrl: opt.optimizedPublicUrl ?? undefined,
    };
  } catch (err) {
    onStatusChange?.("OPTIMIZATION_FAILED");
    return {
      objectKey: presign.objectKey,
      publicUrl: fallbackPublicUrl,
      fileName: file.name,
      contentType,
      isPrimary: existingCount === 0,
      sortOrder: existingCount,
      status: "OPTIMIZATION_FAILED",
      optimizationError: err instanceof Error ? err.message : "Optimization failed.",
    };
  }
}
