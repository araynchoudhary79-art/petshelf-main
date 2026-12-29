import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { UserRole as SharedUserRole } from "@petshelf/shared-types";
import {
  PetSpecies,
  ProductStatus,
  SellerKycStatus,
  SubOrderStatus,
  UserRole,
} from "@prisma/client";

interface JsonSchemaObject {
  type?: string;
  format?: string;
  enum?: unknown[];
  $ref?: string;
  properties?: Record<string, JsonSchemaObject>;
  items?: JsonSchemaObject;
  required?: string[];
}

interface OpenApiSpec {
  openapi: string;
  paths: Record<string, Record<string, { responses?: Record<string, unknown> }>>;
  components?: {
    schemas?: Record<string, JsonSchemaObject>;
    securitySchemes?: Record<string, unknown>;
  };
}

function collectRefs(node: unknown, refs: Set<string>): void {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  if (typeof record.$ref === "string") {
    refs.add(record.$ref);
  }
  for (const value of Object.values(record)) {
    collectRefs(value, refs);
  }
}

function isIntegerType(type: unknown): boolean {
  if (type === "integer") return true;
  if (
    Array.isArray(type) &&
    type.includes("integer") &&
    type.every((t) => t === "integer" || t === "null")
  ) {
    return true;
  }
  return false;
}

const ADMIN_STRING_PAISE_SCHEMAS = new Set([
  "AdminOverviewDto",
  "AdminOrderSubOrderSummaryDto",
  "AdminOrderItemDto",
  "AdminCitySalesDto",
  "AdminTopCategoryDto",
  "AdminAnalyticsDto",
]);

function isAllowedStringPaisePath(path: string): boolean {
  for (const schemaName of ADMIN_STRING_PAISE_SCHEMAS) {
    if (path.startsWith(`components.schemas.${schemaName}.properties.`)) {
      return true;
    }
  }
  return false;
}

function collectPaiseFieldTypes(node: unknown, path: string, violations: string[]): void {
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const nextPath = `${path}.${key}`;
    if (key.endsWith("Paise") && value && typeof value === "object") {
      const schema = value as JsonSchemaObject;
      const isStringBigInt = schema.type === "string" && isAllowedStringPaisePath(nextPath);
      if (!isStringBigInt && (!isIntegerType(schema.type) || schema.format !== "int64")) {
        violations.push(
          `${nextPath} (got type=${String(schema.type)}, format=${String(schema.format)})`,
        );
      }
    }
    collectPaiseFieldTypes(value, nextPath, violations);
  }
}

function assertEnumSubset(
  documented: unknown[] | undefined,
  sourceEnum: Record<string, string>,
  label: string,
): void {
  assert.ok(
    Array.isArray(documented) && documented.length > 0,
    `${label} must define an enum array`,
  );
  const allowed = new Set(Object.values(sourceEnum));
  for (const value of documented) {
    assert.ok(
      typeof value === "string" && allowed.has(value),
      `${label} contains "${String(value)}" which is not in ${JSON.stringify([...allowed])}`,
    );
  }
}

describe("OpenAPI 3.1 Contract Parity", async () => {
  const specPath = resolve(process.cwd(), "openapi.json");
  const raw = await readFile(specPath, "utf8");
  const spec = JSON.parse(raw) as OpenApiSpec;
  const schemas = spec.components?.schemas ?? {};

  it("declares OpenAPI 3.1.0 with zero broken $ref pointers", () => {
    assert.equal(spec.openapi, "3.1.0");
    const refs = new Set<string>();
    collectRefs(spec, refs);
    assert.ok(refs.size > 0, "Expected at least one $ref in openapi.json");

    const schemaNames = new Set(Object.keys(schemas));
    const broken = [...refs].filter((ref) => {
      if (!ref.startsWith("#/components/schemas/")) return false;
      return !schemaNames.has(ref.slice("#/components/schemas/".length));
    });
    assert.deepEqual(broken, []);
  });

  it("uses /api/v1/ prefix on all versioned endpoints (excluding /health)", () => {
    const invalid = Object.keys(spec.paths).filter(
      (p) => p !== "/health" && !p.startsWith("/api/v1/"),
    );
    assert.deepEqual(invalid, []);
  });

  it("documents all *Paise monetary fields as integer int64", () => {
    const violations: string[] = [];
    collectPaiseFieldTypes(schemas, "components.schemas", violations);
    assert.deepEqual(violations, []);
  });

  it("matches runtime @prisma/client and @petshelf/shared-types enums", () => {
    assert.deepEqual(Object.values(SharedUserRole), Object.values(UserRole));
    assertEnumSubset(
      schemas.UserSummaryDto?.properties?.role?.enum,
      UserRole,
      "UserSummaryDto.role",
    );
    assertEnumSubset(
      schemas.SellerProfileDto?.properties?.kycStatus?.enum,
      SellerKycStatus,
      "SellerProfileDto.kycStatus",
    );
    assertEnumSubset(
      schemas.AdminModerateProductDto?.properties?.status?.enum,
      ProductStatus,
      "AdminModerateProductDto.status",
    );
    assert.ok(
      schemas.AdminModerateProductDto?.properties?.status?.enum?.includes("APPROVED"),
      "ProductStatus moderation must include APPROVED",
    );
    assert.ok(
      !schemas.AdminModerateProductDto?.properties?.status?.enum?.includes("ACTIVE"),
      "ProductStatus moderation must not use ACTIVE",
    );
    assertEnumSubset(
      schemas.CategoryDto?.properties?.species?.enum,
      PetSpecies,
      "CategoryDto.species",
    );
    assertEnumSubset(
      schemas.UpdateSubOrderStatusDto?.properties?.status?.enum,
      SubOrderStatus,
      "UpdateSubOrderStatusDto.status",
    );
    assert.deepEqual(schemas.CheckoutRequestDto?.properties?.paymentMethod?.enum, [
      "RAZORPAY",
      "COD",
    ]);
  });

  it("documents standard success and RFC 7807 error envelopes plus security schemes", () => {
    assert.ok(spec.components?.securitySchemes?.["access-token"]);
    assert.ok(spec.components?.securitySchemes?.["refresh_token"]);

    const errorEnvelope = schemas.ErrorEnvelopeDto;
    assert.ok(errorEnvelope, "ErrorEnvelopeDto must exist");
    assert.deepEqual(errorEnvelope.properties?.success?.enum, [false]);
    assert.ok(errorEnvelope.required?.includes("error"));

    const checkoutResp = spec.paths["/api/v1/orders/checkout"]?.post?.responses?.["201"] as
      { content?: { "application/json"?: { schema?: JsonSchemaObject } } } | undefined;
    const checkoutSchema = checkoutResp?.content?.["application/json"]?.schema;
    assert.deepEqual(checkoutSchema?.properties?.success?.enum, [true]);
    assert.ok(checkoutSchema?.required?.includes("data"));
  });
});
