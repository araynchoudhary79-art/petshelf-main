import { type SellerKycStatus } from "@petshelf/shared-types";
import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";
import { validateLogoFile } from "./settings-validation";

export interface SellerServicePin {
  pinCode: string;
  isActive: boolean;
  minOrderPaise?: number | undefined;
}

export interface SellerStoreProfile {
  displayName: string;
  bio: string;
  phone: string;
  pickupAddress: string;
  sameDayCutoff: string;
  isActive: boolean;
  kycStatus: SellerKycStatus;
  logoKey?: string | undefined;
  logoUrl?: string | undefined;
}

export interface SellerSettingsData {
  profile: SellerStoreProfile;
  servicePins: SellerServicePin[];
}

export interface UpdateSellerSettingsInput {
  displayName: string;
  bio: string;
  phone: string;
  pickupAddress: string;
  sameDayCutoff: string;
  isActive: boolean;
  logoKey?: string | undefined;
  servicePins: SellerServicePin[];
}

export interface XhrLike {
  open: (method: string, url: string) => void;
  setRequestHeader: (name: string, value: string) => void;
  send: (body: Blob) => void;
  status: number;
  upload: {
    onprogress:
      ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  };
  onload: (() => void) | null;
  onerror: (() => void) | null;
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

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await safeReadJson(res)) as {
    error?: { message?: string };
    message?: string;
  } | null;
  return body?.error?.message ?? body?.message ?? `${fallback} (HTTP ${res.status}).`;
}

export async function fetchSellerSettings(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerSettingsData> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const [profileRes, areasRes] = await Promise.all([
    fetchFn(`${base}/seller/profile`, {
      method: "GET",
      credentials: "include",
    }),
    fetchFn(`${base}/seller/service-areas`, {
      method: "GET",
      credentials: "include",
    }),
  ]);

  if (profileRes.status === 401 || profileRes.status === 403) {
    throw new Error(`Seller access denied (HTTP ${profileRes.status}).`);
  }
  if (!profileRes.ok) {
    throw new Error(await parseErrorMessage(profileRes, "Failed to load seller settings"));
  }

  const profileJson = await safeReadJson(profileRes);
  const profileRaw = unwrapEnvelope<Record<string, unknown>>(profileJson);

  let servicePins: SellerServicePin[] = [];
  if (areasRes.ok) {
    const areasRaw = unwrapEnvelope<Array<Record<string, unknown>>>(await safeReadJson(areasRes));
    if (Array.isArray(areasRaw)) {
      servicePins = areasRaw.map((area) => ({
        pinCode: String(area.pincode ?? area.pinCode ?? ""),
        isActive: Boolean(area.isActive ?? true),
        ...(typeof area.freeDeliveryAbovePaise === "number"
          ? { minOrderPaise: area.freeDeliveryAbovePaise }
          : {}),
      }));
    }
  }

  if ("profile" in profileRaw && profileRaw.profile) {
    return profileRaw as unknown as SellerSettingsData;
  }

  return {
    profile: {
      displayName: String(profileRaw.businessName ?? profileRaw.displayName ?? ""),
      bio: String(profileRaw.bio ?? ""),
      phone: String(profileRaw.phone ?? ""),
      pickupAddress: String(profileRaw.pickupAddress ?? ""),
      sameDayCutoff: String(profileRaw.sameDayCutoff ?? "14:00"),
      isActive: Boolean(profileRaw.isActive ?? true),
      kycStatus: (profileRaw.kycStatus ?? "PENDING") as SellerKycStatus,
      ...(typeof profileRaw.logoKey === "string" ? { logoKey: profileRaw.logoKey } : {}),
      ...(typeof profileRaw.logoUrl === "string" ? { logoUrl: profileRaw.logoUrl } : {}),
    },
    servicePins,
  };
}

export async function updateSellerSettings(
  input: UpdateSellerSettingsInput,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerSettingsData> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const profileRes = await fetchFn(`${base}/seller/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      businessName: input.displayName,
      pickupAddress: input.pickupAddress,
    }),
  });

  if (profileRes.status === 401 || profileRes.status === 403) {
    throw new Error(`Seller access denied (HTTP ${profileRes.status}).`);
  }
  if (!profileRes.ok) {
    throw new Error(await parseErrorMessage(profileRes, "Failed to save seller settings"));
  }

  const activePins = input.servicePins.filter((pin) => pin.isActive).map((pin) => pin.pinCode);

  if (activePins.length > 0) {
    const areaRes = await fetchFn(`${base}/seller/service-areas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        pincodes: activePins,
        deliveryFeePaise: 0,
        deliverySpeed: "NEXT_DAY",
      }),
    });
    if (!areaRes.ok) {
      throw new Error(await parseErrorMessage(areaRes, "Failed to save seller service areas"));
    }
  }

  const json = await safeReadJson(profileRes);
  const profileRaw = unwrapEnvelope<Record<string, unknown>>(json);
  if ("profile" in profileRaw && profileRaw.profile) {
    return profileRaw as unknown as SellerSettingsData;
  }

  return {
    profile: {
      displayName: String(profileRaw.businessName ?? input.displayName),
      bio: input.bio,
      phone: input.phone,
      pickupAddress: String(profileRaw.pickupAddress ?? input.pickupAddress),
      sameDayCutoff: input.sameDayCutoff,
      isActive: Boolean(profileRaw.isActive ?? input.isActive),
      kycStatus: (profileRaw.kycStatus ?? "PENDING") as SellerKycStatus,
      ...(input.logoKey ? { logoKey: input.logoKey } : {}),
    },
    servicePins: input.servicePins,
  };
}

export async function uploadStoreLogo(params: {
  file: File;
  onProgress?: ((percent: number) => void) | undefined;
  fetchFn?: typeof fetch | undefined;
  createXhr?: (() => XhrLike) | undefined;
  apiBaseUrl?: string | undefined;
}): Promise<{ objectKey: string; publicUrl: string | null }> {
  const { file, onProgress } = params;
  const validation = validateLogoFile(file);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Invalid store logo file.");
  }

  const fetchImpl = params.fetchFn ?? fetch;
  const base = resolveApiBaseUrl(params.apiBaseUrl);

  const presignRes = await fetchImpl(`${base}/media/presign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      purpose: "PRODUCT_IMAGE",
      contentType: file.type,
      sizeBytes: file.size,
      entityId: "store-logo",
    }),
  });

  if (!presignRes.ok) {
    throw new Error(await parseErrorMessage(presignRes, "Failed to presign store logo upload"));
  }

  const presign = unwrapEnvelope<{
    uploadUrl: string;
    objectKey: string;
    publicUrl: string | null;
  }>(await safeReadJson(presignRes));

  const xhr = params.createXhr ? params.createXhr() : (new XMLHttpRequest() as unknown as XhrLike);

  await new Promise<void>((resolve, reject) => {
    xhr.open("PUT", presign.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      reject(new Error(`Logo upload failed (HTTP ${xhr.status}).`));
    };

    xhr.onerror = () => reject(new Error("Network error during logo upload."));
    xhr.send(file);
  });

  return {
    objectKey: presign.objectKey,
    publicUrl: presign.publicUrl,
  };
}

export async function deleteSellerServiceArea(
  areaId: string,
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ deleted: boolean; id: string }> {
  const base = resolveApiBaseUrl(apiBaseUrl);
  const res = await fetchFn(`${base}/seller/service-areas/${encodeURIComponent(areaId)}`, {
    method: "DELETE",
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Seller access denied (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to delete service area"));
  }

  const data = unwrapEnvelope<{ deleted?: boolean; id?: string }>(await safeReadJson(res));
  return { deleted: data?.deleted ?? true, id: data?.id ?? areaId };
}
