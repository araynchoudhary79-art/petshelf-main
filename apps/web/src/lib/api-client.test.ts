import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  DEFAULT_API_BASE_URL,
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
  createApiClient,
  createIdempotencyKey,
} from "./api-client";
import { authKeys, catalogKeys, orderKeys, reviewKeys } from "./query-keys";
import { server } from "@/mocks/server";
import { MOCK_ACCESS_TOKEN, MOCK_REFRESHED_ACCESS_TOKEN, mockCustomerUser } from "@/mocks/fixtures";

const BASE_URL = "http://localhost:4000";

describe("apiClient", () => {
  it("attaches x-request-id header and unwraps success envelope", async () => {
    let seenRequestId: string | null = null;
    server.use(
      http.get(`${BASE_URL}/api/v1/auth/me`, ({ request }) => {
        seenRequestId = request.headers.get(REQUEST_ID_HEADER);
        return HttpResponse.json(
          { success: true, data: mockCustomerUser },
          { headers: { [REQUEST_ID_HEADER]: seenRequestId ?? "" } },
        );
      }),
    );

    const client = createApiClient({
      baseUrl: BASE_URL,
      createRequestId: () => "trace-123",
    });
    client.setAccessToken(MOCK_ACCESS_TOKEN);

    const result = await client.requestEnvelope<typeof mockCustomerUser>("/api/v1/auth/me");
    expect(seenRequestId).toBe("trace-123");
    expect(result.requestId).toBe("trace-123");
    expect(result.data).toEqual(mockCustomerUser);
  });

  it("deduplicates concurrent 401 refresh requests (single-flight)", async () => {
    let refreshCount = 0;

    server.use(
      http.post(`${BASE_URL}/api/v1/auth/refresh`, async ({ request }) => {
        expect(request.headers.get(CSRF_HEADER)).toBe(CSRF_HEADER_VALUE);
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return HttpResponse.json({
          success: true,
          data: {
            accessToken: MOCK_REFRESHED_ACCESS_TOKEN,
            expiresIn: 900,
            user: mockCustomerUser,
          },
        });
      }),
      http.get(`${BASE_URL}/api/v1/auth/me`, ({ request }) => {
        const auth = request.headers.get("authorization");
        if (auth === `Bearer ${MOCK_REFRESHED_ACCESS_TOKEN}`) {
          return HttpResponse.json({ success: true, data: mockCustomerUser });
        }
        return HttpResponse.json(
          {
            success: false,
            error: { code: "UNAUTHORIZED", message: "Expired", requestId: "req-401" },
          },
          { status: 401 },
        );
      }),
    );

    const client = createApiClient({ baseUrl: BASE_URL });
    client.setAccessToken("expired-token");

    const [a, b, c] = await Promise.all([
      client.get("/api/v1/auth/me"),
      client.get("/api/v1/auth/me"),
      client.get("/api/v1/auth/me"),
    ]);

    expect(refreshCount).toBe(1);
    expect(a).toEqual(mockCustomerUser);
    expect(b).toEqual(mockCustomerUser);
    expect(c).toEqual(mockCustomerUser);
    expect(client.getAccessToken()).toBe(MOCK_REFRESHED_ACCESS_TOKEN);
  });

  it("clears token and throws ApiClientError when refresh fails", async () => {
    const onAuthFailure = vi.fn();

    server.use(
      http.post(`${BASE_URL}/api/v1/auth/refresh`, () => {
        return HttpResponse.json(
          {
            success: false,
            error: {
              code: "UNAUTHORIZED",
              message: "Invalid refresh cookie",
              requestId: "ref-err",
            },
          },
          { status: 401 },
        );
      }),
      http.get(`${BASE_URL}/api/v1/addresses`, () => {
        return HttpResponse.json(
          {
            success: false,
            error: { code: "UNAUTHORIZED", message: "Token expired", requestId: "addr-401" },
          },
          { status: 401 },
        );
      }),
    );

    const client = createApiClient({ baseUrl: BASE_URL, onAuthFailure });
    client.setAccessToken("expired-token");

    await expect(client.get("/api/v1/addresses")).rejects.toBeInstanceOf(ApiClientError);
    expect(onAuthFailure).toHaveBeenCalledTimes(1);
    expect(client.getAccessToken()).toBeNull();
  });

  it("builds hierarchical query keys", () => {
    expect(authKeys.me()).toEqual(["auth", "me"]);
    expect(orderKeys.detail("ord-1")).toEqual(["orders", "detail", "ord-1"]);
    expect(reviewKeys.byProduct("prod-1", { page: 2, limit: 10 })).toEqual([
      "reviews",
      "product",
      "prod-1",
      { page: 2, limit: 10 },
    ]);
    expect(catalogKeys.products({ species: "DOG" })).toEqual([
      "catalog",
      "products",
      { species: "DOG" },
    ]);
  });

  it("defaults base URL to port 4000 and propagates Idempotency-Key header", async () => {
    expect(DEFAULT_API_BASE_URL).toBe("http://localhost:4000");

    let seenIdempotencyKey: string | null = null;
    server.use(
      http.post(`${BASE_URL}/api/v1/orders/checkout`, ({ request }) => {
        seenIdempotencyKey = request.headers.get(IDEMPOTENCY_KEY_HEADER);
        return HttpResponse.json({ success: true, data: { ok: true } }, { status: 201 });
      }),
    );

    const idemKey = createIdempotencyKey();
    expect(idemKey.length).toBeGreaterThanOrEqual(8);

    const client = createApiClient();
    client.setAccessToken(MOCK_ACCESS_TOKEN);
    await client.post(
      "/api/v1/orders/checkout",
      { addressId: "22222222-2222-4222-8222-222222222222" },
      { idempotencyKey: idemKey },
    );

    expect(seenIdempotencyKey).toBe(idemKey);
  });
});
