import { describe, expect, it } from "vitest";
import { ApiClientError, createApiClient } from "@/lib/api-client";
import {
  MOCK_ACCESS_TOKEN,
  MOCK_REFRESHED_ACCESS_TOKEN,
  mockAddresses,
  mockCustomerUser,
} from "./fixtures";

const BASE_URL = "http://localhost:4000";

describe("MSW handlers aligned with openapi.json", () => {
  it("serves GET /health matching HealthResponse schema", async () => {
    const client = createApiClient({ baseUrl: BASE_URL });
    const health = await client.get<{
      status: string;
      checks: { postgres: { status: string }; redis: { status: string } };
    }>("/health");

    expect(health.status).toBe("ok");
    expect(health.checks.postgres.status).toBe("up");
    expect(health.checks.redis.status).toBe("up");
  });

  it("validates login payload and returns access token + user", async () => {
    const client = createApiClient({ baseUrl: BASE_URL });
    const res = await client.post<{
      accessToken: string;
      expiresIn: number;
      user: typeof mockCustomerUser;
    }>("/api/v1/auth/login", {
      email: "customer@petshelf.test",
      password: "Password123",
    });

    expect(res.accessToken).toBe(MOCK_ACCESS_TOKEN);
    expect(res.expiresIn).toBe(900);
    expect(res.user.email).toBe("customer@petshelf.test");
  });

  it("enforces X-Requested-With CSRF header on refresh", async () => {
    const rawRes = await fetch(`${BASE_URL}/api/v1/auth/refresh`, { method: "POST" });
    expect(rawRes.status).toBe(403);

    const client = createApiClient({ baseUrl: BASE_URL });
    const refreshed = await client.refreshAccessToken();
    expect(refreshed).toBe(MOCK_REFRESHED_ACCESS_TOKEN);
  });

  it("returns addresses with bearer auth and enforces Idempotency-Key on checkout", async () => {
    const client = createApiClient({ baseUrl: BASE_URL });
    client.setAccessToken(MOCK_ACCESS_TOKEN);

    const addresses = await client.get<typeof mockAddresses>("/api/v1/addresses");
    expect(addresses).toHaveLength(1);
    expect(addresses[0]?.pincode).toBe("302017");

    await expect(
      client.post("/api/v1/orders/checkout", {
        addressId: mockAddresses[0]?.id,
      }),
    ).rejects.toMatchObject({ status: 400, code: "BAD_REQUEST" } satisfies Partial<ApiClientError>);

    const order = await client.post<{
      orderId: string;
      orderNumber: string;
      razorpay: { razorpayOrderId: string; amountPaise: number; currency: string; keyId: string };
    }>(
      "/api/v1/orders/checkout",
      { addressId: mockAddresses[0]?.id },
      { idempotencyKey: "idem-key-123456" },
    );
    expect(order.orderNumber).toBe("PS-2026-1001");
    expect(order.orderId).toBe("ord-jaipur-1001");
    expect(order.razorpay.currency).toBe("INR");
    expect(order.razorpay.amountPaise).toBeGreaterThan(0);

    const ordersList = await client.requestEnvelope<Array<{ orderNumber: string }>>(
      "/api/v1/orders",
      { params: { page: 1, limit: 10 } },
    );
    expect(ordersList.data).toHaveLength(2);
    expect(ordersList.data[0]?.orderNumber).toBe("PS-2026-1001");
    expect(ordersList.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
  });

  it("returns full WishlistItemView for POST and { deleted: true, productId } for DELETE", async () => {
    const client = createApiClient({ baseUrl: BASE_URL });
    client.setAccessToken(MOCK_ACCESS_TOKEN);
    const productId = "11111111-1111-4111-8111-111111111111";

    const added = await client.post<{
      id: string;
      productId: string;
      product: { id: string; minPricePaise: string; status: string };
    }>("/api/v1/wishlist", { productId });
    expect(added.productId).toBe(productId);
    expect(added.product.id).toBe(productId);
    expect(added.product.minPricePaise).toBe("49900");
    expect(added.product.status).toBe("APPROVED");

    const result = await client.delete<{ deleted: boolean; productId: string }>(
      `/api/v1/wishlist/${productId}`,
    );
    expect(result).toEqual({ deleted: true, productId });
  });

  it("returns { items, pagination } matching live API for product reviews", async () => {
    const client = createApiClient({ baseUrl: BASE_URL });
    const result = await client.get<{
      items: unknown[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>("/api/v1/products/11111111-1111-4111-8111-111111111111/reviews", {
      params: { page: 2, limit: 5 },
    });
    expect(result).toEqual({
      items: [],
      pagination: {
        page: 2,
        limit: 5,
        total: 0,
        totalPages: 0,
      },
    });
  });
});
