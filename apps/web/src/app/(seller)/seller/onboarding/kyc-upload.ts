export const MAX_KYC_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_KYC_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;

export type AllowedKycMimeType = (typeof ALLOWED_KYC_MIME_TYPES)[number];

export interface KycFileValidationResult {
  valid: boolean;
  error?: string | undefined;
}

export interface UploadedKycAsset {
  objectKey: string;
  fileName: string;
  contentType: AllowedKycMimeType;
  sizeBytes: number;
}

export interface PresignResponse {
  uploadUrl: string;
  objectKey: string;
  bucket: string;
  expiresInSeconds: number;
  publicUrl: string | null;
}

export interface XhrLike {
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

export interface UploadKycParams {
  file: File;
  apiBaseUrl: string;
  entityId?: string | undefined;
  onProgress?: ((percent: number) => void) | undefined;
  signal?: AbortSignal | undefined;
  fetchFn?: typeof fetch | undefined;
  createXhr?: (() => XhrLike) | undefined;
}

export function validateKycFile(
  file: Pick<File, "type" | "size" | "name">,
): KycFileValidationResult {
  if (!(ALLOWED_KYC_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      valid: false,
      error: `Unsupported file type (${file.type || "unknown"}). Allowed: PDF, JPG, PNG.`,
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: "File is empty.",
    };
  }
  if (file.size > MAX_KYC_BYTES) {
    return {
      valid: false,
      error: `File "${file.name}" exceeds the 10 MB KYC limit.`,
    };
  }
  return { valid: true };
}

export async function uploadKycDocument(params: UploadKycParams): Promise<UploadedKycAsset> {
  const { file, apiBaseUrl, entityId, onProgress, signal } = params;
  const validation = validateKycFile(file);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Invalid KYC file.");
  }

  if (signal?.aborted) {
    throw new Error("Upload cancelled.");
  }

  const fetchImpl = params.fetchFn ?? fetch;
  const presignUrl = `${apiBaseUrl.replace(/\/+$/, "")}/media/presign`;

  const presignRes = await fetchImpl(presignUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      purpose: "KYC_DOCUMENT",
      contentType: file.type,
      sizeBytes: file.size,
      ...(entityId ? { entityId } : {}),
    }),
  });

  if (!presignRes.ok) {
    throw new Error(`Failed to request presigned upload URL (HTTP ${presignRes.status}).`);
  }

  const presignData = (await presignRes.json()) as PresignResponse;
  const xhr = params.createXhr ? params.createXhr() : (new XMLHttpRequest() as unknown as XhrLike);

  await new Promise<void>((resolve, reject) => {
    const onAbortSignal = () => {
      xhr.abort();
    };

    if (signal) {
      if (signal.aborted) {
        reject(new Error("Upload cancelled."));
        return;
      }
      signal.addEventListener("abort", onAbortSignal, { once: true });
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener("abort", onAbortSignal);
      }
    };

    xhr.open("PUT", presignData.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      reject(new Error(`Direct storage upload failed with HTTP ${xhr.status}.`));
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error during direct storage upload."));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new Error("Upload cancelled."));
    };

    xhr.send(file);
  });

  // Never expose private presigned upload URLs in form state; store only objectKey.
  return {
    objectKey: presignData.objectKey,
    fileName: file.name,
    contentType: file.type as AllowedKycMimeType,
    sizeBytes: file.size,
  };
}
