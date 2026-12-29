import type { ApiErrorResponse, AuthUserDto } from "@petshelf/shared-types";
import type { z } from "zod";

export const REQUEST_ID_HEADER = "x-request-id";
export const CSRF_HEADER = "X-Requested-With";
export const CSRF_HEADER_VALUE = "XMLHttpRequest";
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";
export const REFRESH_ENDPOINT = "/api/v1/auth/refresh";

export const DEFAULT_API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/**
 * Resolves the API v1 base URL consistently across all portal clients.
 * Strips trailing slashes and appends `/api/v1` when absent.
 */
export function resolveApiBaseUrl(rawBase: string = DEFAULT_API_BASE_URL): string {
  const normalized = rawBase.trim().replace(/\/+$/, "");
  if (!normalized) {
    return "http://localhost:4000/api/v1";
  }
  return normalized.endsWith("/api/v1") ? normalized : `${normalized}/api/v1`;
}

/**
 * Parses a fetch Response body as JSON without throwing an unhandled SyntaxError
 * on empty or non-JSON (e.g. 502/504 HTML proxy) responses.
 */
export async function safeReadJson(res: Pick<Response, "json">): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function createIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiEnvelopeResult<T> {
  data: T;
  meta?: PaginationMeta;
  requestId: string;
}

export interface AuthRefreshPayload {
  accessToken: string;
  expiresIn: number;
  user: AuthUserDto;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly details?: unknown;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export interface ApiRequestOptions<T> {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: HeadersInit;
  params?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  /** Disable automatic 401 refresh retry for this request. */
  skipAuthRefresh?: boolean;
  /** Attach X-Requested-With: XMLHttpRequest CSRF header (auto-enabled for auth cookie routes). */
  csrf?: boolean;
  /** Attach Idempotency-Key header for safe mutation retries (e.g. checkout). */
  idempotencyKey?: string;
  /** Optional Zod schema to runtime-validate the unwrapped `data` payload. */
  schema?: z.ZodType<T>;
  /** Override base URL (useful in tests). */
  baseUrl?: string;
}

export interface ApiClientConfig {
  baseUrl?: string;
  getAccessToken?: () => string | null;
  setAccessToken?: (token: string | null) => void;
  onAuthFailure?: () => void;
  fetchImpl?: typeof fetch;
  createRequestId?: () => string;
}

function defaultCreateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

function isErrorEnvelope(value: unknown): value is ApiErrorResponse {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.success === false &&
    typeof record.error === "object" &&
    record.error !== null &&
    typeof (record.error as Record<string, unknown>).code === "string"
  );
}

function isSuccessEnvelope(
  value: unknown,
): value is { success: true; data: unknown; meta?: PaginationMeta; requestId?: string } {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.success === true && "data" in record;
}

function shouldSkipRefreshByPath(path: string): boolean {
  return (
    path.startsWith(REFRESH_ENDPOINT) ||
    path.startsWith("/api/v1/auth/login") ||
    path.startsWith("/api/v1/auth/register") ||
    path.startsWith("/api/v1/auth/logout")
  );
}

function requiresCsrfHeader(path: string, explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return path.startsWith(REFRESH_ENDPOINT) || path.startsWith("/api/v1/auth/logout");
}

async function safeParseJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (response.status === 204 || (!contentType.includes("json") && contentType.trim().length > 0)) {
    return undefined;
  }
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function createApiClient(config: ApiClientConfig = {}) {
  let inMemoryAccessToken: string | null = null;
  let inflightRefresh: Promise<string | null> | null = null;

  const baseUrl = config.baseUrl ?? DEFAULT_API_BASE_URL;
  const fetchImpl = config.fetchImpl ?? ((input, init) => fetch(input, init));
  const createRequestId = config.createRequestId ?? defaultCreateRequestId;

  const getToken = () => (config.getAccessToken ? config.getAccessToken() : inMemoryAccessToken);

  const setToken = (token: string | null) => {
    inMemoryAccessToken = token;
    config.setAccessToken?.(token);
  };

  async function refreshAccessToken(): Promise<string | null> {
    if (inflightRefresh) {
      return inflightRefresh;
    }

    inflightRefresh = (async () => {
      const requestId = createRequestId();
      try {
        const response = await fetchImpl(buildUrl(baseUrl, REFRESH_ENDPOINT), {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            [REQUEST_ID_HEADER]: requestId,
            [CSRF_HEADER]: CSRF_HEADER_VALUE,
          },
        });

        if (!response.ok) {
          setToken(null);
          config.onAuthFailure?.();
          return null;
        }

        const payload = await safeParseJson(response);
        const data = isSuccessEnvelope(payload) ? payload.data : payload;
        if (
          typeof data === "object" &&
          data !== null &&
          typeof (data as Partial<AuthRefreshPayload>).accessToken === "string"
        ) {
          const nextToken = (data as AuthRefreshPayload).accessToken;
          setToken(nextToken);
          return nextToken;
        }

        setToken(null);
        config.onAuthFailure?.();
        return null;
      } catch {
        setToken(null);
        config.onAuthFailure?.();
        return null;
      } finally {
        inflightRefresh = null;
      }
    })();

    return inflightRefresh;
  }

  async function executeRequest<T>(
    path: string,
    options: ApiRequestOptions<T>,
    hasRetriedAfterRefresh: boolean,
  ): Promise<ApiEnvelopeResult<T>> {
    const method = options.method ?? "GET";
    const requestId = createRequestId();
    const headers = new Headers(options.headers);

    headers.set("Accept", "application/json");
    if (!headers.has(REQUEST_ID_HEADER)) {
      headers.set(REQUEST_ID_HEADER, requestId);
    }

    const token = getToken();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    if (requiresCsrfHeader(path, options.csrf)) {
      headers.set(CSRF_HEADER, CSRF_HEADER_VALUE);
    }

    if (options.idempotencyKey !== undefined && options.idempotencyKey.trim().length > 0) {
      headers.set(IDEMPOTENCY_KEY_HEADER, options.idempotencyKey.trim());
    }

    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      if (options.body instanceof FormData) {
        body = options.body;
      } else {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        body = JSON.stringify(options.body);
      }
    }

    const fetchInit: RequestInit = {
      method,
      headers,
      credentials: "include",
    };
    if (body !== undefined) {
      fetchInit.body = body;
    }
    if (options.signal !== undefined) {
      fetchInit.signal = options.signal;
    }

    const response = await fetchImpl(
      buildUrl(options.baseUrl ?? baseUrl, path, options.params),
      fetchInit,
    );

    const responseRequestId =
      response.headers.get(REQUEST_ID_HEADER) ?? headers.get(REQUEST_ID_HEADER) ?? requestId;

    if (
      response.status === 401 &&
      !hasRetriedAfterRefresh &&
      !options.skipAuthRefresh &&
      !shouldSkipRefreshByPath(path)
    ) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) {
        const retryHeaders = new Headers(options.headers);
        retryHeaders.set("Authorization", `Bearer ${refreshedToken}`);
        retryHeaders.set(REQUEST_ID_HEADER, responseRequestId);
        return executeRequest<T>(path, { ...options, headers: retryHeaders }, true);
      }
    }

    const payload = await safeParseJson(response);

    if (!response.ok) {
      if (isErrorEnvelope(payload)) {
        throw new ApiClientError({
          status: response.status,
          code: payload.error.code,
          message: payload.error.message,
          details: payload.error.details,
          requestId: payload.error.requestId ?? responseRequestId,
        });
      }

      throw new ApiClientError({
        status: response.status,
        code: `HTTP_${response.status}`,
        message: response.statusText || "Request failed",
        requestId: responseRequestId,
      });
    }

    const rawData = isSuccessEnvelope(payload) ? payload.data : payload;
    const meta = isSuccessEnvelope(payload) ? payload.meta : undefined;
    const resolvedRequestId =
      (isSuccessEnvelope(payload) ? payload.requestId : undefined) ?? responseRequestId;

    const validatedData = options.schema ? options.schema.parse(rawData) : (rawData as T);

    return {
      data: validatedData,
      ...(meta !== undefined ? { meta } : {}),
      requestId: resolvedRequestId,
    };
  }

  async function request<T>(path: string, options: ApiRequestOptions<T> = {}): Promise<T> {
    const result = await executeRequest<T>(path, options, false);
    return result.data;
  }

  async function requestEnvelope<T>(
    path: string,
    options: ApiRequestOptions<T> = {},
  ): Promise<ApiEnvelopeResult<T>> {
    return executeRequest<T>(path, options, false);
  }

  return {
    getAccessToken: getToken,
    setAccessToken: setToken,
    refreshAccessToken,
    request,
    requestEnvelope,
    get: <T>(path: string, options?: Omit<ApiRequestOptions<T>, "method" | "body">) =>
      request<T>(path, { ...options, method: "GET" }),
    post: <T>(
      path: string,
      body?: unknown,
      options?: Omit<ApiRequestOptions<T>, "method" | "body">,
    ) => request<T>(path, { ...options, method: "POST", body }),
    patch: <T>(
      path: string,
      body?: unknown,
      options?: Omit<ApiRequestOptions<T>, "method" | "body">,
    ) => request<T>(path, { ...options, method: "PATCH", body }),
    delete: <T>(path: string, options?: Omit<ApiRequestOptions<T>, "method" | "body">) =>
      request<T>(path, { ...options, method: "DELETE" }),
  };
}

export const apiClient = createApiClient();
