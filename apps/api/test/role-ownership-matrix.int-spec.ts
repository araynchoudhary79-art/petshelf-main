import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { RequestMethod, type INestApplication } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants.js";
import { ModulesContainer, NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { PrismaService } from "../src/infra/prisma.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";
import {
  createTestCategory,
  createTestCity,
  createTestProductWithVariant,
  createTestSeller,
} from "./helpers/test-factories.js";

type ActorName = "unauth" | "customer" | "sellerA" | "sellerB" | "admin";
const ALL_ACTORS: readonly ActorName[] = ["unauth", "customer", "sellerA", "sellerB", "admin"];

interface RouteFixtures {
  cityId: string;
  pincode: string;
  categoryId: string;
  customerAddressId: string;
  customerCartItemId: string;
  customerOrderId: string;
  customerSubOrderId: string;
  customerWishlistProductId: string;
  productId: string;
  productSlug: string;
  variantId: string;
  sellerAProductId: string;
  sellerAVariantId: string;
  sellerASubOrderId: string;
  sellerAServiceAreaId: string;
  tokens: Record<Exclude<ActorName, "unauth">, string>;
}

interface MatrixEntry {
  buildRequest: (
    actor: ActorName,
    fixtures: RouteFixtures,
  ) => {
    path: string;
    headers?: Record<string, string>;
    body?: unknown;
  };
  assertResponse: (
    actor: ActorName,
    status: number,
    json: Record<string, unknown>,
    routeKey: string,
  ) => void;
}

const WEBHOOK_SECRET = "matrix_webhook_secret_test_only_123456";
const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000000";
let ipCounter = 1;

function nextTestIp(): string {
  ipCounter++;
  const octet3 = Math.floor(ipCounter / 250) % 250;
  const octet4 = (ipCounter % 250) + 1;
  return `198.51.${octet3}.${octet4}`;
}

function joinApiPath(...parts: string[]): string {
  const joined = parts
    .map((p) => p.replace(/^\/+|\/+$/g, ""))
    .filter((p) => p.length > 0)
    .join("/");
  return `/${joined}`;
}

function discoverApiV1Routes(app: INestApplication): string[] {
  const container = app.get(ModulesContainer);
  const discovered = new Set<string>();

  for (const moduleRef of container.values()) {
    for (const wrapper of moduleRef.controllers.values()) {
      const controllerType = wrapper.metatype;
      const instance = wrapper.instance as Record<string, unknown> | undefined;
      if (!controllerType || !instance) continue;

      const controllerPathMeta = Reflect.getMetadata(PATH_METADATA, controllerType) as
        string | string[] | undefined;
      const controllerPaths = Array.isArray(controllerPathMeta)
        ? controllerPathMeta
        : [controllerPathMeta ?? ""];

      const proto = Object.getPrototypeOf(instance) as Record<string, unknown>;
      for (const propName of Object.getOwnPropertyNames(proto)) {
        if (propName === "constructor") continue;
        const handler = proto[propName];
        if (typeof handler !== "function") continue;

        const methodEnum = Reflect.getMetadata(METHOD_METADATA, handler) as
          RequestMethod | undefined;
        if (methodEnum === undefined) continue;

        const routePathMeta = Reflect.getMetadata(PATH_METADATA, handler) as
          string | string[] | undefined;
        const routePaths = Array.isArray(routePathMeta) ? routePathMeta : [routePathMeta ?? ""];

        const methodName = RequestMethod[methodEnum];
        if (!methodName) continue;

        for (const cPath of controllerPaths) {
          if (cPath === "health") continue;
          for (const rPath of routePaths) {
            const fullPath = joinApiPath("api/v1", cPath, rPath);
            discovered.add(`${methodName} ${fullPath}`);
          }
        }
      }
    }
  }

  return [...discovered].sort();
}

function assertAuthRequired(actor: ActorName, status: number, routeKey: string): void {
  if (actor === "unauth") {
    assert.equal(status, 401, `${routeKey} must return 401 for unauth (got ${status})`);
  } else {
    assert.ok(
      status !== 401 && status !== 403,
      `${routeKey} unexpectedly rejected ${actor} with ${status}`,
    );
  }
}

function assertAdminOnly(actor: ActorName, status: number, routeKey: string): void {
  if (actor === "unauth") {
    assert.equal(status, 401, `${routeKey} must return 401 for unauth (got ${status})`);
  } else if (actor === "admin") {
    assert.ok(
      status !== 401 && status !== 403,
      `${routeKey} unexpectedly denied admin with ${status}`,
    );
  } else {
    assert.equal(status, 403, `${routeKey} must deny ${actor} with 403 (got ${status})`);
  }
}

function assertSellerRoleRoute(
  actor: ActorName,
  status: number,
  routeKey: string,
  opts: { allowAdminWithoutProfile404?: boolean; sellerBExpected?: number } = {},
): void {
  if (actor === "unauth") {
    assert.equal(status, 401, `${routeKey} must return 401 for unauth (got ${status})`);
  } else if (actor === "customer") {
    assert.equal(status, 403, `${routeKey} must deny customer with 403 (got ${status})`);
  } else if (actor === "admin") {
    if (opts.allowAdminWithoutProfile404 !== false) {
      assert.equal(
        status,
        404,
        `${routeKey} admin without seller profile expected 404 (got ${status})`,
      );
    } else {
      assert.ok(status !== 401 && status !== 403, `${routeKey} admin got ${status}`);
    }
  } else if (actor === "sellerB" && opts.sellerBExpected !== undefined) {
    assert.equal(
      status,
      opts.sellerBExpected,
      `${routeKey} sellerB expected ${opts.sellerBExpected} (got ${status})`,
    );
  } else {
    assert.ok(
      status !== 401 && status !== 403,
      `${routeKey} unexpectedly rejected ${actor} with ${status}`,
    );
  }
}

function assertNotAuthDenied(actor: ActorName, status: number, routeKey: string): void {
  assert.ok(
    status !== 401 && status !== 403,
    `${routeKey} (public) unexpectedly rejected ${actor} with ${status}`,
  );
}

const ROUTE_MATRIX: Record<string, MatrixEntry> = {
  // ---------------- Addresses (JWT + strict userId ownership) ----------------
  "GET /api/v1/addresses": {
    buildRequest: () => ({ path: "/api/v1/addresses" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "POST /api/v1/addresses": {
    buildRequest: (_actor, fx) => ({
      path: "/api/v1/addresses",
      body: {
        label: "Office",
        recipientName: "Matrix Tester",
        recipientPhone: "9876543210",
        line1: "22 MI Road",
        pincode: fx.pincode,
      },
    }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "PATCH /api/v1/addresses/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/addresses/${fx.customerAddressId}`,
      body: { label: "Updated Home" },
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 404, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },
  "DELETE /api/v1/addresses/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/addresses/${fx.customerAddressId}`,
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 404, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },

  // ---------------- Admin (16 routes, ADMIN role only) ----------------
  "GET /api/v1/admin/overview": {
    buildRequest: () => ({ path: "/api/v1/admin/overview" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/sellers": {
    buildRequest: () => ({ path: "/api/v1/admin/sellers" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "PATCH /api/v1/admin/sellers/:id/kyc": {
    buildRequest: () => ({
      path: `/api/v1/admin/sellers/${NON_EXISTENT_UUID}/kyc`,
      body: { status: "UNDER_REVIEW" },
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "PATCH /api/v1/admin/users/:id/status": {
    buildRequest: () => ({
      path: `/api/v1/admin/users/${NON_EXISTENT_UUID}/status`,
      body: { isActive: false, reason: "Matrix validation check" },
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "PATCH /api/v1/admin/products/:id/moderate": {
    buildRequest: () => ({
      path: `/api/v1/admin/products/${NON_EXISTENT_UUID}/moderate`,
      body: { status: "APPROVED" },
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "POST /api/v1/admin/categories": {
    buildRequest: () => ({ path: "/api/v1/admin/categories", body: {} }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "PATCH /api/v1/admin/categories/:id": {
    buildRequest: () => ({
      path: `/api/v1/admin/categories/${NON_EXISTENT_UUID}`,
      body: {},
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "POST /api/v1/admin/brands": {
    buildRequest: () => ({ path: "/api/v1/admin/brands", body: {} }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "POST /api/v1/admin/cities": {
    buildRequest: () => ({ path: "/api/v1/admin/cities", body: {} }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "POST /api/v1/admin/pincodes": {
    buildRequest: () => ({ path: "/api/v1/admin/pincodes", body: {} }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/orders": {
    buildRequest: () => ({ path: "/api/v1/admin/orders" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "POST /api/v1/admin/sub-orders/:id/refund": {
    buildRequest: () => ({
      path: `/api/v1/admin/sub-orders/${NON_EXISTENT_UUID}/refund`,
      body: { reason: "Matrix test refund check" },
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "PATCH /api/v1/admin/returns/:id": {
    buildRequest: () => ({
      path: `/api/v1/admin/returns/${NON_EXISTENT_UUID}`,
      body: { status: "REJECTED", notes: "Matrix test" },
    }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/analytics": {
    buildRequest: () => ({ path: "/api/v1/admin/analytics" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/analytics/breakdown": {
    buildRequest: () => ({ path: "/api/v1/admin/analytics/breakdown" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/audit-logs": {
    buildRequest: () => ({ path: "/api/v1/admin/audit-logs" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/fraud-alerts": {
    buildRequest: () => ({ path: "/api/v1/admin/fraud-alerts" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },
  "GET /api/v1/admin/fraud-alerts/detailed": {
    buildRequest: () => ({ path: "/api/v1/admin/fraud-alerts/detailed" }),
    assertResponse: (actor, status, _json, key) => assertAdminOnly(actor, status, key),
  },

  // ---------------- Auth (9 routes) ----------------
  "POST /api/v1/auth/register": {
    buildRequest: () => ({ path: "/api/v1/auth/register", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/auth/login": {
    buildRequest: () => ({ path: "/api/v1/auth/login", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/auth/refresh": {
    buildRequest: () => ({ path: "/api/v1/auth/refresh", body: {} }),
    assertResponse: (actor, status, json, key) => {
      assert.equal(status, 403, `${key} without CSRF header for ${actor}`);
      assert.equal((json.error as { code?: string } | undefined)?.code, "CSRF_VALIDATION_FAILED");
    },
  },
  "POST /api/v1/auth/forgot-password": {
    buildRequest: () => ({ path: "/api/v1/auth/forgot-password", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/auth/reset-password": {
    buildRequest: () => ({ path: "/api/v1/auth/reset-password", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/auth/password-reset/request": {
    buildRequest: () => ({ path: "/api/v1/auth/password-reset/request", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/auth/password-reset/confirm": {
    buildRequest: () => ({ path: "/api/v1/auth/password-reset/confirm", body: {} }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/auth/me": {
    buildRequest: () => ({ path: "/api/v1/auth/me" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "POST /api/v1/auth/logout": {
    buildRequest: () => ({ path: "/api/v1/auth/logout", body: {} }),
    assertResponse: (actor, status, json, key) => {
      assert.equal(status, 403, `${key} without CSRF header for ${actor}`);
      assert.equal((json.error as { code?: string } | undefined)?.code, "CSRF_VALIDATION_FAILED");
    },
  },

  // ---------------- Cart (JWT + strict userId ownership) ----------------
  "GET /api/v1/cart": {
    buildRequest: () => ({ path: "/api/v1/cart" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "POST /api/v1/cart/items": {
    buildRequest: (_actor, fx) => ({
      path: "/api/v1/cart/items",
      body: { variantId: fx.variantId, quantity: 1 },
    }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "PATCH /api/v1/cart/items/:itemId": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/cart/items/${fx.customerCartItemId}`,
      body: { quantity: 2 },
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 404, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },
  "DELETE /api/v1/cart/items/:itemId": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/cart/items/${fx.customerCartItemId}`,
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 404, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },

  // ---------------- Public Catalog / Cities / Serviceability / Stubs ----------------
  "GET /api/v1/categories": {
    buildRequest: () => ({ path: "/api/v1/categories" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/brands": {
    buildRequest: () => ({ path: "/api/v1/brands" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/products": {
    buildRequest: () => ({ path: "/api/v1/products" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/products/:slug": {
    buildRequest: (_actor, fx) => ({ path: `/api/v1/products/${fx.productSlug}` }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/cities": {
    buildRequest: () => ({ path: "/api/v1/cities" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/serviceability/check": {
    buildRequest: (_actor, fx) => ({ path: `/api/v1/serviceability/check?pincode=${fx.pincode}` }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/reviews": {
    buildRequest: () => ({ path: "/api/v1/reviews" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/search": {
    buildRequest: () => ({ path: "/api/v1/search" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "GET /api/v1/sellers": {
    buildRequest: () => ({ path: "/api/v1/sellers" }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },

  // ---------------- Notifications (JWT required) ----------------
  "GET /api/v1/notifications": {
    buildRequest: () => ({ path: "/api/v1/notifications" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },

  // ---------------- Orders & Sub-Orders (JWT + strict userId ownership) ----------------
  "POST /api/v1/orders/checkout": {
    buildRequest: () => ({
      path: "/api/v1/orders/checkout",
      headers: { "Idempotency-Key": `matrix-${randomUUID()}` },
      body: { addressId: NON_EXISTENT_UUID },
    }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "GET /api/v1/orders": {
    buildRequest: () => ({ path: "/api/v1/orders" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "GET /api/v1/orders/:id": {
    buildRequest: (_actor, fx) => ({ path: `/api/v1/orders/${fx.customerOrderId}` }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 403, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },
  "POST /api/v1/orders/:id/cancel": {
    buildRequest: () => ({
      path: `/api/v1/orders/${NON_EXISTENT_UUID}/cancel`,
      body: { reason: "Matrix ownership test" },
    }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "POST /api/v1/sub-orders/:id/return": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/sub-orders/${fx.customerSubOrderId}/return`,
      body: { reason: "Matrix return IDOR test" },
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 400, `${key} owner (not delivered)`);
      else if (actor === "admin") {
        // Admin is allowed to initiate returns on behalf of customers
        assert.equal(status, 400, `${key} admin (not delivered)`);
      } else {
        assert.equal(status, 403, `${key} IDOR check for ${actor} (got ${status})`);
      }
    },
  },

  // ---------------- Payments Webhook (HMAC required, not JWT) ----------------
  "POST /api/v1/webhooks/razorpay": {
    buildRequest: () => ({
      path: "/api/v1/webhooks/razorpay",
      body: { event: "payment.captured" },
    }),
    assertResponse: (actor, status, json, key) => {
      assert.equal(status, 401, `${key} unsigned must fail 401 for ${actor}`);
      assert.equal(
        (json.error as { code?: string } | undefined)?.code,
        "INVALID_WEBHOOK_SIGNATURE",
      );
    },
  },

  // ---------------- Media (JWT + purpose-based RBAC + ADMIN 60s KYC viewer) ----------------
  "POST /api/v1/media/presign": {
    buildRequest: () => ({
      path: "/api/v1/media/presign",
      body: {
        purpose: "KYC_DOCUMENT",
        contentType: "application/pdf",
        sizeBytes: 2048,
      },
    }),
    assertResponse: (actor, status, json, key) => {
      if (actor === "unauth") {
        assert.equal(status, 401, `${key} must return 401 for unauth (got ${status})`);
      } else if (actor === "customer") {
        assert.equal(status, 403, `${key} must deny customer KYC presign (got ${status})`);
      } else {
        assert.equal(status, 200, `${key} expected 200 for ${actor} (got ${status})`);
        const data = json.data as {
          bucket?: string;
          expiresInSeconds?: number;
          publicUrl?: unknown;
        };
        assert.equal(data?.expiresInSeconds, 300);
        assert.equal(data?.publicUrl, null);
      }
    },
  },
  "POST /api/v1/media/kyc/presign-view": {
    buildRequest: () => ({
      path: "/api/v1/media/kyc/presign-view",
      body: {
        key: "kyc/11111111-1111-4111-8111-111111111111/matrix-kyc.pdf",
      },
    }),
    assertResponse: (actor, status, json, key) => {
      assertAdminOnly(actor, status, key);
      if (actor === "admin") {
        const data = json.data as { expiresInSeconds?: number };
        assert.equal(data?.expiresInSeconds, 60);
      }
    },
  },
  "POST /api/v1/media/optimize": {
    buildRequest: () => ({
      path: "/api/v1/media/optimize",
      body: {},
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 403, `${key} customer forbidden`);
      else assert.equal(status, 400, `${key} validation after RBAC for ${actor} (got ${status})`);
    },
  },

  // ---------------- Product Reviews ----------------
  "GET /api/v1/products/:id/reviews": {
    buildRequest: (_actor, fx) => ({ path: `/api/v1/products/${fx.productId}/reviews` }),
    assertResponse: (actor, status, _json, key) => assertNotAuthDenied(actor, status, key),
  },
  "POST /api/v1/products/:id/reviews": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/products/${fx.productId}/reviews`,
      body: { rating: 5, title: "Great" },
    }),
    assertResponse: (actor, status, json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else {
        assert.equal(status, 403, `${key} purchase gating for ${actor}`);
        assert.equal(
          (json.error as { code?: string } | undefined)?.code,
          "VERIFIED_PURCHASE_REQUIRED",
        );
      }
    },
  },

  // ---------------- Seller Portal (19 routes) ----------------
  "POST /api/v1/seller/onboarding": {
    buildRequest: () => ({ path: "/api/v1/seller/onboarding", body: {} }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "GET /api/v1/seller/onboarding/status": {
    buildRequest: () => ({ path: "/api/v1/seller/onboarding/status" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "GET /api/v1/seller/profile": {
    buildRequest: () => ({ path: "/api/v1/seller/profile" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },
  "PATCH /api/v1/seller/profile": {
    buildRequest: () => ({ path: "/api/v1/seller/profile", body: {} }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { allowAdminWithoutProfile404: false }),
  },
  "GET /api/v1/seller/service-areas": {
    buildRequest: () => ({ path: "/api/v1/seller/service-areas" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },
  "POST /api/v1/seller/service-areas": {
    buildRequest: () => ({ path: "/api/v1/seller/service-areas", body: {} }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { allowAdminWithoutProfile404: false }),
  },
  "DELETE /api/v1/seller/service-areas/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/service-areas/${fx.sellerAServiceAreaId}`,
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "GET /api/v1/seller/products": {
    buildRequest: () => ({ path: "/api/v1/seller/products" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },
  "POST /api/v1/seller/products": {
    buildRequest: () => ({ path: "/api/v1/seller/products", body: {} }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { allowAdminWithoutProfile404: false }),
  },
  "PATCH /api/v1/seller/products/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/products/${fx.sellerAProductId}`,
      body: { title: "Updated Seller A Title" },
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "DELETE /api/v1/seller/products/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/products/${fx.sellerAProductId}`,
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "POST /api/v1/seller/products/:id/variants": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/products/${fx.sellerAProductId}/variants`,
      body: {
        sku: `MX-VAR-${randomUUID().slice(0, 8)}`,
        label: "500 g",
        mrpPaise: 50000,
        pricePaise: 45000,
        stockQuantity: 10,
      },
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "PATCH /api/v1/seller/variants/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/variants/${fx.sellerAVariantId}`,
      body: { stockQuantity: 12 },
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "PATCH /api/v1/seller/variants/:id/inventory": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/variants/${fx.sellerAVariantId}/inventory`,
      body: { stockQuantity: 15 },
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "GET /api/v1/seller/sub-orders": {
    buildRequest: () => ({ path: "/api/v1/seller/sub-orders" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },
  "GET /api/v1/seller/sub-orders/:id": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/sub-orders/${fx.sellerASubOrderId}`,
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "PATCH /api/v1/seller/sub-orders/:id/status": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/seller/sub-orders/${fx.sellerASubOrderId}/status`,
      body: { status: "PACKED" },
    }),
    assertResponse: (actor, status, _json, key) =>
      assertSellerRoleRoute(actor, status, key, { sellerBExpected: 403 }),
  },
  "GET /api/v1/seller/earnings": {
    buildRequest: () => ({ path: "/api/v1/seller/earnings" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },
  "GET /api/v1/seller/payouts/export": {
    buildRequest: () => ({ path: "/api/v1/seller/payouts/export" }),
    assertResponse: (actor, status, _json, key) => assertSellerRoleRoute(actor, status, key),
  },

  // ---------------- Wishlist (JWT + strict userId ownership) ----------------
  "GET /api/v1/wishlist": {
    buildRequest: () => ({ path: "/api/v1/wishlist" }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "POST /api/v1/wishlist": {
    buildRequest: (_actor, fx) => ({
      path: "/api/v1/wishlist",
      body: { productId: fx.productId },
    }),
    assertResponse: (actor, status, _json, key) => assertAuthRequired(actor, status, key),
  },
  "DELETE /api/v1/wishlist/:productId": {
    buildRequest: (_actor, fx) => ({
      path: `/api/v1/wishlist/${fx.customerWishlistProductId}`,
    }),
    assertResponse: (actor, status, _json, key) => {
      if (actor === "unauth") assert.equal(status, 401, `${key} unauth`);
      else if (actor === "customer") assert.equal(status, 200, `${key} owner`);
      else assert.equal(status, 404, `${key} IDOR check for ${actor} (got ${status})`);
    },
  },
};

let harness: PostgresTestHarness;
let redisContainerId: string | undefined;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;
let fixtures: RouteFixtures;

function startDisposableRedis(): { id: string; url: string } {
  const id = execFileSync(
    "docker",
    ["run", "-d", "--rm", "-p", "127.0.0.1::6379", "redis:7-alpine"],
    { encoding: "utf8" },
  ).trim();
  const portLine = execFileSync("docker", ["port", id, "6379/tcp"], { encoding: "utf8" })
    .split(/\r?\n/)[0]
    ?.trim();
  const port = portLine?.split(":").pop();
  if (!port || !/^\d+$/.test(port)) {
    execFileSync("docker", ["rm", "-f", id]);
    throw new Error(`Failed to resolve ephemeral Redis port from "${portLine ?? ""}"`);
  }
  for (let i = 0; i < 30; i++) {
    try {
      const pong = execFileSync("docker", ["exec", id, "redis-cli", "ping"], {
        encoding: "utf8",
      }).trim();
      if (pong === "PONG") {
        break;
      }
    } catch {
      // Wait for Redis readiness
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  return { id, url: `redis://127.0.0.1:${port}` };
}

before(async () => {
  harness = await setupPostgresTestHarness();
  const redis = startDisposableRedis();
  redisContainerId = redis.id;
  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = redis.url;
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.TRUST_PROXY = "true";
  process.env.JWT_ACCESS_SECRET = "role_matrix_access_secret_more_than_32_characters_01";
  process.env.JWT_REFRESH_SECRET = "role_matrix_refresh_secret_more_than_32_characters_02";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.RAZORPAY_KEY_ID = "rzp_test_matrix";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_matrix_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAZORPAY_MODE = "test";

  const { AppModule } = await import("../src/app.module.js");
  app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  const expressApp = app.getHttpAdapter().getInstance() as {
    set?: (name: string, value: unknown) => void;
  };
  expressApp.set?.("trust proxy", true);
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  const tokenService = app.get(TokenService);

  const city = await createTestCity(prisma);
  const pincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
  const pin = await prisma.serviceablePincode.create({
    data: { pincode, cityId: city.id, areaName: "Malviya Nagar", isServiceable: true },
  });
  const category = await createTestCategory(prisma);

  const customer = await prisma.user.create({
    data: {
      email: `mx-cust-${randomUUID().slice(0, 8)}@petshelf.test`,
      passwordHash: "hash",
      fullName: "Matrix Customer",
      role: "CUSTOMER",
    },
  });
  const sellerA = await createTestSeller(prisma, city.id);
  const sellerB = await createTestSeller(prisma, city.id);
  const admin = await prisma.user.create({
    data: {
      email: `mx-admin-${randomUUID().slice(0, 8)}@petshelf.test`,
      passwordHash: "hash",
      fullName: "Matrix Admin",
      role: "ADMIN",
    },
  });

  const sellerAServiceArea = await prisma.sellerServiceArea.create({
    data: {
      sellerId: sellerA.seller.id,
      pincodeId: pin.id,
      deliveryFeePaise: 4000n,
      isActive: true,
    },
  });

  const { product, variant } = await createTestProductWithVariant(prisma, {
    sellerId: sellerA.seller.id,
    categoryId: category.id,
    mrpPaise: 60000n,
    pricePaise: 50000n,
    stockQuantity: 20,
  });
  const { product: sellerAProduct, variant: sellerAVariant } = await createTestProductWithVariant(
    prisma,
    {
      sellerId: sellerA.seller.id,
      categoryId: category.id,
      mrpPaise: 80000n,
      pricePaise: 70000n,
      stockQuantity: 10,
    },
  );
  const { product: customerOnlyWishlistProduct } = await createTestProductWithVariant(prisma, {
    sellerId: sellerA.seller.id,
    categoryId: category.id,
    mrpPaise: 40000n,
    pricePaise: 35000n,
    stockQuantity: 5,
  });

  const customerAddress = await prisma.address.create({
    data: {
      userId: customer.id,
      cityId: city.id,
      label: "Home",
      recipientName: "Matrix Customer",
      recipientPhone: "9876543210",
      line1: "1 Matrix Lane",
      pincode,
      isDefault: true,
    },
  });
  const customerCart = await prisma.cart.create({ data: { userId: customer.id } });
  const customerCartItem = await prisma.cartItem.create({
    data: { cartId: customerCart.id, variantId: variant.id, quantity: 1 },
  });
  const customerOrder = await prisma.order.create({
    data: {
      orderNumber: `PS-MX-${randomUUID().slice(0, 8)}`,
      userId: customer.id,
      cityId: city.id,
      idempotencyKey: `mx-order-${randomUUID()}`,
      status: "CONFIRMED",
      subtotalPaise: 50000n,
      deliveryFeePaise: 0n,
      discountPaise: 0n,
      totalPaise: 50000n,
      addressSnapshot: { pincode },
      subOrders: {
        create: {
          subOrderNumber: `SUB-MX-${randomUUID().slice(0, 8)}`,
          sellerId: sellerA.seller.id,
          status: "CONFIRMED",
          subtotalPaise: 50000n,
          deliveryFeePaise: 0n,
          commissionBps: 1000,
          commissionPaise: 5000n,
          sellerNetPaise: 45000n,
          items: {
            create: {
              variantId: variant.id,
              productTitle: product.title,
              variantName: variant.variantName,
              sku: variant.sku,
              quantity: 1,
              unitMrpPaise: 60000n,
              unitPricePaise: 50000n,
              lineTotalPaise: 50000n,
            },
          },
        },
      },
    },
    include: { subOrders: true },
  });
  const customerSubOrderId = customerOrder.subOrders[0]!.id;

  await prisma.wishlistItem.create({
    data: { userId: customer.id, productId: customerOnlyWishlistProduct.id },
  });

  fixtures = {
    cityId: city.id,
    pincode,
    categoryId: category.id,
    customerAddressId: customerAddress.id,
    customerCartItemId: customerCartItem.id,
    customerOrderId: customerOrder.id,
    customerSubOrderId,
    customerWishlistProductId: customerOnlyWishlistProduct.id,
    productId: product.id,
    productSlug: product.slug,
    variantId: variant.id,
    sellerAProductId: sellerAProduct.id,
    sellerAVariantId: sellerAVariant.id,
    sellerASubOrderId: customerSubOrderId,
    sellerAServiceAreaId: sellerAServiceArea.id,
    tokens: {
      customer: tokenService.signAccessToken({ id: customer.id, role: "CUSTOMER" }).accessToken,
      sellerA: tokenService.signAccessToken({ id: sellerA.user.id, role: "SELLER" }).accessToken,
      sellerB: tokenService.signAccessToken({ id: sellerB.user.id, role: "SELLER" }).accessToken,
      admin: tokenService.signAccessToken({ id: admin.id, role: "ADMIN" }).accessToken,
    },
  };
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (redisContainerId) {
    try {
      execFileSync("docker", ["rm", "-f", redisContainerId]);
    } catch {
      // Container already removed
    }
  }
  if (harness) {
    await harness.teardown();
  }
});

describe("Automated Full-API Role & Ownership Matrix (5 actors, live route discovery)", () => {
  it("covers 100% of registered /api/v1/* routes with zero uncovered entries", () => {
    const discovered = discoverApiV1Routes(app);
    const declared = Object.keys(ROUTE_MATRIX).sort();
    assert.ok(discovered.length > 0, "Expected registered /api/v1/* routes");
    assert.deepEqual(discovered, declared);
  });

  it("verifies access control and IDOR isolation across all 5 actors on every route", async () => {
    const discovered = discoverApiV1Routes(app);
    const orderedRoutes = [
      ...discovered.filter((k) => !k.startsWith("DELETE ")),
      ...discovered.filter((k) => k.startsWith("DELETE ")),
    ];

    const actorOrder: ActorName[] = ["unauth", "sellerB", "admin", "customer", "sellerA"];
    assert.equal(actorOrder.length, ALL_ACTORS.length);

    for (const routeKey of orderedRoutes) {
      const entry = ROUTE_MATRIX[routeKey]!;
      const method = routeKey.split(" ")[0]!;

      for (const actor of actorOrder) {
        const spec = entry.buildRequest(actor, fixtures);
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "X-Forwarded-For": nextTestIp(),
          ...spec.headers,
        };
        if (actor !== "unauth") {
          headers.Authorization = `Bearer ${fixtures.tokens[actor]}`;
        }

        const res = await fetch(`${baseUrl}${spec.path}`, {
          method,
          headers,
          ...(spec.body !== undefined ? { body: JSON.stringify(spec.body) } : {}),
        });
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        entry.assertResponse(actor, res.status, json, routeKey);
      }
    }

    // Confirm valid CSRF-protected refresh/logout and valid HMAC webhook succeed
    const refreshWithCsrf = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": nextTestIp(),
        "X-Requested-With": "XMLHttpRequest",
      },
    });
    assert.equal(refreshWithCsrf.status, 401);

    const logoutWithCsrf = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": nextTestIp(),
        "X-Requested-With": "XMLHttpRequest",
      },
    });
    assert.equal(logoutWithCsrf.status, 200);

    const signedBody = Buffer.from(JSON.stringify({ event: "order.matrix.check" }), "utf8");
    const webhookSig = createHmac("sha256", WEBHOOK_SECRET).update(signedBody).digest("hex");
    const validWebhook = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": webhookSig,
        "X-Razorpay-Event-Id": `evt_mx_${randomUUID()}`,
      },
      body: signedBody,
    });
    assert.equal(validWebhook.status, 200);
  });

  it("enforces cross-seller IDOR isolation on sellerA product and variant inventory with zero mutation", async () => {
    const prisma = harness.prisma;
    const beforeProduct = await prisma.product.findUniqueOrThrow({
      where: { id: fixtures.productId },
      select: { title: true, status: true },
    });
    const beforeVariant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: fixtures.variantId },
      select: { stockQuantity: true },
    });

    const sellerBHeaders = {
      "Content-Type": "application/json",
      "X-Forwarded-For": nextTestIp(),
      Authorization: `Bearer ${fixtures.tokens.sellerB}`,
    };

    const patchProductRes = await fetch(`${baseUrl}/api/v1/seller/products/${fixtures.productId}`, {
      method: "PATCH",
      headers: sellerBHeaders,
      body: JSON.stringify({ title: "Hijacked Product Title" }),
    });
    assert.ok(
      patchProductRes.status === 403 || patchProductRes.status === 404,
      `Expected 403/404 for sellerB PATCH product, got ${patchProductRes.status}`,
    );

    const patchInventoryRes = await fetch(
      `${baseUrl}/api/v1/seller/variants/${fixtures.variantId}/inventory`,
      {
        method: "PATCH",
        headers: sellerBHeaders,
        body: JSON.stringify({ stockQuantity: 999 }),
      },
    );
    assert.ok(
      patchInventoryRes.status === 403 || patchInventoryRes.status === 404,
      `Expected 403/404 for sellerB PATCH inventory, got ${patchInventoryRes.status}`,
    );

    const deleteProductRes = await fetch(
      `${baseUrl}/api/v1/seller/products/${fixtures.productId}`,
      {
        method: "DELETE",
        headers: sellerBHeaders,
      },
    );
    assert.ok(
      deleteProductRes.status === 403 || deleteProductRes.status === 404,
      `Expected 403/404 for sellerB DELETE product, got ${deleteProductRes.status}`,
    );

    const afterProduct = await prisma.product.findUniqueOrThrow({
      where: { id: fixtures.productId },
      select: { title: true, status: true },
    });
    const afterVariant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: fixtures.variantId },
      select: { stockQuantity: true },
    });

    assert.equal(afterProduct.title, beforeProduct.title);
    assert.equal(afterProduct.status, beforeProduct.status);
    assert.equal(afterVariant.stockQuantity, beforeVariant.stockQuantity);
  });
});
