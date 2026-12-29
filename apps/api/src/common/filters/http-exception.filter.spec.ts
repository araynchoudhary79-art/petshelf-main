import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, type ArgumentsHost } from "@nestjs/common";
import type { ApiErrorResponse } from "@petshelf/shared-types";
import { GlobalHttpExceptionFilter } from "./http-exception.filter.js";

function createMockHost(requestId?: string): {
  host: ArgumentsHost;
  getStatus: () => number;
  getBody: () => ApiErrorResponse | undefined;
  getHeader: (name: string) => string | undefined;
} {
  let statusCode = 0;
  let body: ApiErrorResponse | undefined;
  const headers: Record<string, string> = {};

  const req = {
    headers: requestId ? { "x-request-id": requestId } : {},
  };
  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: ApiErrorResponse) {
      body = payload;
      return this;
    },
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;

  return {
    host,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (name: string) => headers[name],
  };
}

describe("GlobalHttpExceptionFilter", () => {
  it("formats BadRequestException into ApiErrorResponse with X-Request-Id", () => {
    const filter = new GlobalHttpExceptionFilter();
    const { host, getStatus, getBody, getHeader } = createMockHost("req-123");

    filter.catch(
      new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: [{ path: "email", message: "Invalid email", code: "invalid_string" }],
      }),
      host,
    );

    assert.equal(getStatus(), 400);
    assert.equal(getHeader("X-Request-Id"), "req-123");
    const body = getBody();
    assert.ok(body);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.equal(body.error.requestId, "req-123");
    assert.ok(Array.isArray(body.error.details));
  });

  it("hides internal error messages in production", () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const filter = new GlobalHttpExceptionFilter();
      const { host, getStatus, getBody } = createMockHost();
      filter.catch(new Error("SELECT * FROM secret_table failed"), host);

      assert.equal(getStatus(), 500);
      const body = getBody();
      assert.ok(body);
      assert.equal(body.success, false);
      assert.equal(body.error.code, "INTERNAL_SERVER_ERROR");
      assert.equal(body.error.message, "An unexpected error occurred");
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
