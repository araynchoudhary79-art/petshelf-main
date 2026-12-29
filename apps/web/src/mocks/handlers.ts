import {
  AddWishlistItemSchema,
  CreateAddressSchema,
  CreateReviewSchema,
  LoginSchema,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  RegisterSchema,
  UpdateAddressSchema,
  type ApiErrorResponse,
} from "@petshelf/shared-types";
import { HttpResponse, http, type HttpHandler } from "msw";
import {
  addMockCartItem,
  applyMockCoupon,
  buildMockCartView,
  removeMockCartItem,
  removeMockCoupon,
  resetMockCart,
  updateMockCartItemQty,
} from "./cart-fixtures";
import { filterAndPaginateCatalog, getMockProductDetail } from "./catalog-fixtures";
import { cancelMockSubOrder, getMockOrderById, getMockOrders } from "./order-fixtures";
import {
  MOCK_ACCESS_TOKEN,
  MOCK_REFRESHED_ACCESS_TOKEN,
  mockAddresses,
  mockCustomerUser,
  mockHealthResponse,
  mockServiceablePincodes,
  mockWishlistProduct,
} from "./fixtures";

const REQUEST_ID_HEADER = "x-request-id";
const CSRF_HEADER = "x-requested-with";
const CSRF_VALUE = "XMLHttpRequest";

function getRequestId(request: Request): string {
  return request.headers.get(REQUEST_ID_HEADER) ?? "mock-request-id";
}

function jsonSuccess<T>(data: T, request: Request, status = 200, meta?: Record<string, number>) {
  const requestId = getRequestId(request);
  return HttpResponse.json(meta ? { success: true, data, meta } : { success: true, data }, {
    status,
    headers: { [REQUEST_ID_HEADER]: requestId },
  });
}

function jsonError(
  request: Request,
  status: number,
  code: string,
  message: string,
  details?: Array<{ field: string; issue: string }>,
) {
  const requestId = getRequestId(request);
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      requestId,
    },
  };
  return HttpResponse.json(body, {
    status,
    headers: {
      "Content-Type": "application/problem+json",
      [REQUEST_ID_HEADER]: requestId,
    },
  });
}

function hasValidCsrf(request: Request): boolean {
  return request.headers.get(CSRF_HEADER) === CSRF_VALUE;
}

function hasBearerAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  return typeof auth === "string" && auth.startsWith("Bearer ") && auth.length > 7;
}

function zodErrorDetails(issues: Array<{ path: Array<string | number>; message: string }>) {
  return issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    issue: issue.message,
  }));
}

/**
 * Reusable MSW handlers aligned with the live contracts in
 * `apps/api/openapi.json`, `docs/api-contract-alignment.md`, and `@petshelf/shared-types`.
 *
 * Catalog, serviceability, search, seller portal, and admin routes are live on the backend
 * (`/api/v1/cities`, `/api/v1/serviceability/check`, `/api/v1/categories`, `/api/v1/brands`,
 * `/api/v1/products`, `/api/v1/products/:slug`, `/api/v1/search`, `/api/v1/media/*`);
 * add mock handlers here as storefront pages consume them.
 */
export function createHandlers(baseUrl = "http://localhost:4000"): HttpHandler[] {
  const url = (path: string) => `${baseUrl.replace(/\/+$/, "")}${path}`;

  return [
    // Catalog
    http.get(url("/api/v1/catalog/products"), ({ request }) => {
      return jsonSuccess(filterAndPaginateCatalog(new URL(request.url)), request);
    }),

    http.get(url("/api/v1/catalog/products/:slug"), ({ request, params }) => {
      const detail = getMockProductDetail(String(params.slug));
      if (!detail) {
        return jsonError(request, 404, "NOT_FOUND", "Product not found");
      }
      return jsonSuccess(detail, request);
    }),

    // Serviceability
    http.get(url("/api/v1/serviceability/check"), ({ request }) => {
      const reqUrl = new URL(request.url);
      const pincode = (reqUrl.searchParams.get("pincode") ?? "").trim();
      if (!/^[1-9][0-9]{5}$/.test(pincode)) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Enter a valid 6-digit Indian PIN code",
          [{ field: "pincode", issue: "Must be a 6-digit Indian PIN code" }],
        );
      }

      const match = mockServiceablePincodes[pincode];
      if (match) {
        return jsonSuccess(match, request);
      }

      return jsonSuccess(
        {
          pincode,
          serviceable: false,
          cityId: null,
          cityName: null,
          state: null,
          areaName: null,
          codEnabled: false,
        },
        request,
      );
    }),

    // Health
    http.get(url("/health"), ({ request }) => {
      return HttpResponse.json(mockHealthResponse, {
        status: 200,
        headers: { [REQUEST_ID_HEADER]: getRequestId(request) },
      });
    }),

    // Auth
    http.post(url("/api/v1/auth/register"), async ({ request }) => {
      const parsed = RegisterSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        {
          accessToken: MOCK_ACCESS_TOKEN,
          expiresIn: 900,
          user: {
            ...mockCustomerUser,
            email: parsed.data.email,
            fullName: parsed.data.fullName,
            phone: parsed.data.phone ?? null,
          },
        },
        request,
        201,
      );
    }),

    http.post(url("/api/v1/auth/login"), async ({ request }) => {
      const parsed = LoginSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        {
          accessToken: MOCK_ACCESS_TOKEN,
          expiresIn: 900,
          user: { ...mockCustomerUser, email: parsed.data.email },
        },
        request,
      );
    }),

    http.post(url("/api/v1/auth/refresh"), ({ request }) => {
      if (!hasValidCsrf(request)) {
        return jsonError(request, 403, "CSRF_VALIDATION_FAILED", "Missing or invalid CSRF header");
      }
      return jsonSuccess(
        {
          accessToken: MOCK_REFRESHED_ACCESS_TOKEN,
          expiresIn: 900,
          user: mockCustomerUser,
        },
        request,
      );
    }),

    http.get(url("/api/v1/auth/me"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess(mockCustomerUser, request);
    }),

    http.post(url("/api/v1/auth/logout"), ({ request }) => {
      if (!hasValidCsrf(request)) {
        return jsonError(request, 403, "CSRF_VALIDATION_FAILED", "Missing or invalid CSRF header");
      }
      return jsonSuccess({ loggedOut: true as const }, request);
    }),

    http.post(url("/api/v1/auth/password-reset/request"), async ({ request }) => {
      const parsed = PasswordResetRequestSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        { message: "If an account exists for that email, a reset link has been sent." },
        request,
      );
    }),

    http.post(url("/api/v1/auth/password-reset/confirm"), async ({ request }) => {
      const parsed = PasswordResetConfirmSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess({ message: "Password has been reset successfully." }, request);
    }),

    // Addresses
    http.get(url("/api/v1/addresses"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess(mockAddresses, request);
    }),

    http.post(url("/api/v1/addresses"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const parsed = CreateAddressSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        {
          id: "22222222-2222-4222-8222-222222222299",
          ...parsed.data,
          line2: parsed.data.line2 ?? null,
          landmark: parsed.data.landmark ?? null,
          isDefault: parsed.data.isDefault ?? false,
        },
        request,
        201,
      );
    }),

    http.patch(url("/api/v1/addresses/:id"), async ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const parsed = UpdateAddressSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess({ ...mockAddresses[0], ...parsed.data, id: String(params.id) }, request);
    }),

    http.delete(url("/api/v1/addresses/:id"), ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess({ deleted: true, id: String(params.id) }, request);
    }),

    // Cart
    http.get(url("/api/v1/cart"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess(buildMockCartView(), request);
    }),

    http.post(url("/api/v1/cart/items"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body.variantId !== "string" || typeof body.quantity !== "number") {
        return jsonError(request, 400, "VALIDATION_ERROR", "Invalid cart item payload");
      }
      const result = addMockCartItem({
        productId: String(body.productId ?? ""),
        variantId: body.variantId,
        slug: String(body.slug ?? ""),
        title: String(body.title ?? ""),
        variantLabel: String(body.variantLabel ?? "Standard"),
        sellerId: String(body.sellerId ?? "seller-1"),
        sellerName: String(body.sellerName ?? "Jaipur Seller"),
        unitPricePaise: Number(body.unitPricePaise ?? 0),
        stockQuantity: Number(body.stockQuantity ?? 10),
        quantity: body.quantity,
      });
      if ("error" in result) {
        return jsonError(request, 409, "INSUFFICIENT_STOCK", result.error);
      }
      return jsonSuccess(result, request, 201);
    }),

    http.patch(url("/api/v1/cart/items/:itemId"), async ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const body = (await request.json().catch(() => null)) as { quantity?: number } | null;
      if (!body || typeof body.quantity !== "number") {
        return jsonError(request, 400, "VALIDATION_ERROR", "Quantity is required");
      }
      const result = updateMockCartItemQty(String(params.itemId), body.quantity);
      if ("error" in result) {
        return jsonError(request, 409, "INSUFFICIENT_STOCK", result.error);
      }
      return jsonSuccess(result, request);
    }),

    http.delete(url("/api/v1/cart/items/:itemId"), ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess(removeMockCartItem(String(params.itemId)), request);
    }),

    http.post(url("/api/v1/cart/coupon"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const body = (await request.json().catch(() => null)) as { code?: string } | null;
      if (!body?.code) {
        return jsonError(request, 400, "VALIDATION_ERROR", "Coupon code is required");
      }
      const result = applyMockCoupon(body.code);
      if ("error" in result) {
        return jsonError(request, 422, "INVALID_COUPON", result.error);
      }
      return jsonSuccess(result, request);
    }),

    http.delete(url("/api/v1/cart/coupon"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess(removeMockCoupon(), request);
    }),

    // Orders
    http.get(url("/api/v1/orders"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const orders = getMockOrders();
      return jsonSuccess(orders, request, 200, {
        page: 1,
        limit: 20,
        total: orders.length,
        totalPages: 1,
      });
    }),

    http.get(url("/api/v1/orders/:id"), ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const order = getMockOrderById(String(params.id));
      if (!order) {
        return jsonError(request, 404, "NOT_FOUND", "Order not found");
      }
      return jsonSuccess(order, request);
    }),

    http.post(
      url("/api/v1/orders/:orderId/sub-orders/:subOrderId/cancel"),
      ({ request, params }) => {
        if (!hasBearerAuth(request)) {
          return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
        }
        const updated = cancelMockSubOrder(String(params.orderId), String(params.subOrderId));
        if (!updated) {
          return jsonError(request, 409, "CANNOT_CANCEL", "Sub-order cannot be cancelled");
        }
        return jsonSuccess(updated, request);
      },
    ),

    http.post(url("/api/v1/orders/checkout"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const idempotencyKey = request.headers.get("idempotency-key");
      if (!idempotencyKey || idempotencyKey.length < 8) {
        return jsonError(
          request,
          400,
          "BAD_REQUEST",
          "Idempotency-Key header (min 8 chars) is required",
        );
      }
      const cart = buildMockCartView();
      return jsonSuccess(
        {
          orderId: "ord-jaipur-1001",
          orderNumber: "PS-2026-1001",
          razorpay: {
            keyId: "rzp_test_petshelf",
            razorpayOrderId: "order_rzp_mock_1001",
            amountPaise: cart.grandTotalPaise || 172000,
            currency: "INR",
          },
        },
        request,
        201,
      );
    }),

    http.post(url("/api/v1/payments/razorpay/verify"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const body = (await request.json().catch(() => null)) as { orderId?: string } | null;
      resetMockCart([]);
      return jsonSuccess(
        {
          orderId: body?.orderId ?? "ord-jaipur-1001",
          status: "CONFIRMED",
        },
        request,
      );
    }),

    // Returns
    http.post(url("/api/v1/returns/upload-url"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const body = (await request.json().catch(() => null)) as { fileName?: string } | null;
      const safeName = encodeURIComponent(body?.fileName ?? "evidence.jpg");
      return jsonSuccess(
        {
          uploadUrl: `https://r2.petshelf.test/upload/${safeName}`,
          fileUrl: `https://r2.petshelf.test/returns/${Date.now()}-${safeName}`,
        },
        request,
      );
    }),

    http.post(
      url("/api/v1/orders/:orderId/sub-orders/:subOrderId/returns"),
      ({ request, params }) => {
        if (!hasBearerAuth(request)) {
          return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
        }
        return jsonSuccess(
          {
            id: `ret-${String(params.subOrderId)}`,
            status: "REQUESTED",
          },
          request,
          201,
        );
      },
    ),

    // Wishlist
    http.get(url("/api/v1/wishlist"), ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess([], request);
    }),

    http.post(url("/api/v1/wishlist"), async ({ request }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const parsed = AddWishlistItemSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        {
          id: "88888888-8888-4888-8888-888888888888",
          productId: parsed.data.productId,
          createdAt: "2026-12-27T06:00:00.000Z",
          product: {
            ...mockWishlistProduct,
            id: parsed.data.productId,
          },
        },
        request,
        201,
      );
    }),

    http.delete(url("/api/v1/wishlist/:productId"), ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      return jsonSuccess({ deleted: true, productId: String(params.productId) }, request);
    }),

    // Product Reviews
    http.get(url("/api/v1/products/:id/reviews"), ({ request }) => {
      const reqUrl = new URL(request.url);
      const page = Number(reqUrl.searchParams.get("page") ?? "1") || 1;
      const limit = Number(reqUrl.searchParams.get("limit") ?? "10") || 10;
      return jsonSuccess(
        {
          items: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
          },
        },
        request,
        200,
      );
    }),

    http.post(url("/api/v1/products/:id/reviews"), async ({ request, params }) => {
      if (!hasBearerAuth(request)) {
        return jsonError(request, 401, "UNAUTHORIZED", "Authentication required");
      }
      const parsed = CreateReviewSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return jsonError(
          request,
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          zodErrorDetails(parsed.error.issues),
        );
      }
      return jsonSuccess(
        {
          id: "77777777-7777-4777-8777-777777777777",
          productId: String(params.id),
          ...parsed.data,
        },
        request,
        201,
      );
    }),
  ];
}

export const handlers: HttpHandler[] = createHandlers(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
);
