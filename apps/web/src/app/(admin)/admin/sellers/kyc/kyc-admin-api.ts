import { type SellerKycStatus } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../../../lib/api-client";

export interface KycDocumentItem {
  id: string;
  label: string;
  objectKey: string;
  contentType: "application/pdf" | "image/jpeg" | "image/png";
}

export interface KycSubmissionItem {
  id: string;
  storeName: string;
  ownerName: string;
  phone: string;
  gstin?: string | undefined;
  pinCode: string;
  city: string;
  submittedAt: string;
  status: SellerKycStatus;
  rejectionReason?: string | undefined;
  documents: KycDocumentItem[];
}

export interface KycPresignViewResponse {
  url: string;
  viewUrl: string;
  objectKey?: string | undefined;
  expiresAt: string;
  expiresInSeconds: number;
}

export const MIN_REJECTION_REASON_LENGTH = 5;

const API_BASE = resolveApiBaseUrl();

export function validateRejectionReason(reason: string): {
  valid: boolean;
  trimmed: string;
  error?: string | undefined;
} {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_REJECTION_REASON_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Rejection reason must be at least ${MIN_REJECTION_REASON_LENGTH} characters.`,
    };
  }
  return { valid: true, trimmed };
}

function unwrapPayload<T>(raw: unknown): T {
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

export async function fetchKycSubmissions(
  status?: SellerKycStatus | undefined,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<KycSubmissionItem[]> {
  const query = status ? `?kycStatus=${encodeURIComponent(status)}` : "";
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/admin/sellers${query}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Admin access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`Failed to load KYC queue (HTTP ${res.status}).`);
  }

  const json = await safeReadJson(res);
  const items = unwrapPayload<Array<Record<string, unknown>>>(json);
  if (!Array.isArray(items)) {
    return [];
  }

  return items.map((item) => {
    if ("storeName" in item && Array.isArray(item.documents)) {
      return item as unknown as KycSubmissionItem;
    }
    const owner = (item.owner ?? {}) as { name?: string; phone?: string };
    const city = (item.city ?? {}) as { name?: string };
    const docKeys = Array.isArray(item.kycDocKeys) ? (item.kycDocKeys as string[]) : [];
    const rejectionReason =
      typeof item.kycRejectionReason === "string" ? item.kycRejectionReason : undefined;
    const gstin = typeof item.gstin === "string" ? item.gstin : undefined;
    return {
      id: String(item.id ?? ""),
      storeName: String(item.businessName ?? item.storeName ?? ""),
      ownerName: String(owner.name ?? item.ownerName ?? ""),
      phone: String(owner.phone ?? item.phone ?? ""),
      ...(gstin ? { gstin } : {}),
      pinCode: String(item.pickupPincode ?? item.pinCode ?? ""),
      city: String(city.name ?? item.city ?? "Jaipur"),
      submittedAt: String(item.updatedAt ?? item.submittedAt ?? ""),
      status: (item.kycStatus ?? item.status ?? "PENDING") as SellerKycStatus,
      ...(rejectionReason ? { rejectionReason } : {}),
      documents: docKeys.map((key, idx) => ({
        id: `${String(item.id ?? "doc")}-${idx}`,
        label: key.split("/").pop() ?? `Document ${idx + 1}`,
        objectKey: key,
        contentType: key.toLowerCase().endsWith(".pdf")
          ? "application/pdf"
          : key.toLowerCase().endsWith(".png")
            ? "image/png"
            : "image/jpeg",
      })),
    };
  });
}

export async function presignKycDocumentView(
  objectKey: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<KycPresignViewResponse> {
  const trimmedKey = objectKey.trim();
  if (!trimmedKey) {
    throw new Error("KYC document objectKey is required.");
  }

  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/media/kyc/presign-view`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ key: trimmedKey }),
  });

  if (res.status === 401) {
    throw new Error("Authentication required to view private KYC documents (HTTP 401).");
  }
  if (res.status === 403) {
    throw new Error("Admin permission required to view private KYC documents (HTTP 403).");
  }
  if (!res.ok) {
    throw new Error(`Failed to issue 60s KYC view URL (HTTP ${res.status}).`);
  }

  const json = await safeReadJson(res);
  const raw = unwrapPayload<{
    viewUrl?: string;
    url?: string;
    objectKey?: string;
    expiresAt?: string;
    expiresInSeconds?: number;
  }>(json);

  const resolvedUrl = raw?.viewUrl ?? raw?.url ?? "";
  const ttlSeconds = raw?.expiresInSeconds ?? 60;
  const expiresAt = raw?.expiresAt ?? new Date(Date.now() + ttlSeconds * 1000).toISOString();

  return {
    url: resolvedUrl,
    viewUrl: resolvedUrl,
    ...(raw?.objectKey ? { objectKey: raw.objectKey } : {}),
    expiresAt,
    expiresInSeconds: ttlSeconds,
  };
}

export async function approveSellerKyc(
  sellerId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<void> {
  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/sellers/${encodeURIComponent(sellerId)}/kyc`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "APPROVED" }),
    },
  );

  if (!res.ok) {
    throw new Error(`Failed to approve seller KYC (HTTP ${res.status}).`);
  }
}

export async function rejectSellerKyc(
  sellerId: string,
  reason: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ reason: string }> {
  const check = validateRejectionReason(reason);
  if (!check.valid) {
    throw new Error(check.error ?? "Invalid rejection reason.");
  }

  const res = await fetchFn(
    `${resolveApiBaseUrl(apiBaseUrl)}/admin/sellers/${encodeURIComponent(sellerId)}/kyc`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "REJECTED", reason: check.trimmed }),
    },
  );

  if (!res.ok) {
    throw new Error(`Failed to reject seller KYC (HTTP ${res.status}).`);
  }

  return { reason: check.trimmed };
}
