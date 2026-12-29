import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export interface AdminCityItem {
  id: string;
  name: string;
  state: string;
  slug: string;
  isActive: boolean;
  activePincodeCount?: number | undefined;
}

export interface AdminPincodeItem {
  id?: string | undefined;
  pincode: string;
  cityId: string;
  zoneName: string;
  isActive: boolean;
  codEnabled: boolean;
}

export interface ServiceabilityResult {
  pincode: string;
  serviceable: boolean;
  cityId: string | null;
  cityName: string | null;
  state: string | null;
  areaName: string | null;
  codEnabled: boolean;
}

export interface CreateCityPayload {
  name: string;
  state: string;
  slug: string;
  isActive: boolean;
}

export interface CreatePincodePayload {
  pincode: string;
  cityId: string;
  zoneName: string;
  isActive: boolean;
  codEnabled: boolean;
}

export interface BulkPincodeSaveSummary {
  created: AdminPincodeItem[];
  failed: Array<{ pincode: string; message: string }>;
}

export class CitiesApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "CITIES_API_ERROR") {
    super(message);
    this.name = "CitiesApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

interface EnvelopeResponse<T> {
  success?: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
}

async function requestEnvelope<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network request failed";
    throw new CitiesApiError(`Network error: ${message}`, 0, "NETWORK_ERROR");
  }

  const body = (await safeReadJson(response)) as EnvelopeResponse<T> | null;

  if (!response.ok) {
    const fallbackMessage =
      response.status === 401
        ? "Your admin session has expired. Please sign in again."
        : response.status === 403
          ? "You do not have permission to manage cities or PIN codes."
          : response.status === 409
            ? "A city or PIN code with these details already exists."
            : `Request failed with status ${response.status}.`;
    const message = body?.error?.message ?? body?.message ?? fallbackMessage;
    const code = body?.error?.code ?? `HTTP_${response.status}`;
    throw new CitiesApiError(message, response.status, code);
  }

  if (body && "data" in body && body.data !== undefined) {
    return body.data;
  }

  return body as T;
}

export async function fetchCities(): Promise<AdminCityItem[]> {
  const data = await requestEnvelope<AdminCityItem[]>("/cities", { method: "GET" });
  return Array.isArray(data) ? data : [];
}

export async function createCity(payload: CreateCityPayload): Promise<AdminCityItem> {
  return requestEnvelope<AdminCityItem>("/admin/cities", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCityPincodes(cityId: string): Promise<AdminPincodeItem[]> {
  const encodedCityId = encodeURIComponent(cityId);
  try {
    const data = await requestEnvelope<AdminPincodeItem[]>(
      `/admin/pincodes?cityId=${encodedCityId}`,
      { method: "GET" },
    );
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err instanceof CitiesApiError && err.status === 404) {
      return [];
    }
    throw err;
  }
}

export async function createPincode(payload: CreatePincodePayload): Promise<AdminPincodeItem> {
  return requestEnvelope<AdminPincodeItem>("/admin/pincodes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createBulkPincodes(
  cityId: string,
  pincodes: string[],
  options: { zoneName: string; isActive: boolean; codEnabled: boolean },
): Promise<BulkPincodeSaveSummary> {
  const created: AdminPincodeItem[] = [];
  const failed: Array<{ pincode: string; message: string }> = [];

  for (const pincode of pincodes) {
    try {
      const saved = await createPincode({
        pincode,
        cityId,
        zoneName: options.zoneName,
        isActive: options.isActive,
        codEnabled: options.codEnabled,
      });
      created.push(saved);
    } catch (err) {
      const message = err instanceof CitiesApiError ? err.message : "Failed to save PIN code.";
      failed.push({ pincode, message });
    }
  }

  return { created, failed };
}

export async function checkServiceability(pincode: string): Promise<ServiceabilityResult> {
  const encodedPin = encodeURIComponent(pincode.trim());
  return requestEnvelope<ServiceabilityResult>(`/serviceability/check?pincode=${encodedPin}`, {
    method: "GET",
  });
}
