import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, NotFoundException, type ArgumentsHost } from "@nestjs/common";
import { z } from "zod";
import { ErrorEnvelope, GlobalExceptionFilter } from "./global-exception.filter.js";

function createMockHost(requestId?: string): {
  host: ArgumentsHost;
  getStatus: () => number;
  getBody: () => ErrorEnvelope | undefined;
  getHeader: (name: string) => string | undefined;
} {
  let statusCode = 0;
  let body: ErrorEnvelope | undefined;
  const headers = new Map<string, string>();
  const req = { id: requestId, headers: {} };
  const res = {
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    setHeader: (name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
      return res;
    },
    json: (payload: ErrorEnvelope) => {
      body = payload;
      return res;
    },
  };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return {
    host,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  };
}

describe("GlobalExceptionFilter", () => {
  const filter = new GlobalExceptionFilter();

  it("formats ZodError as VALIDATION_ERROR with details and requestId", () => {
    const schema = z.object({ price: z.number().positive() });
    const parsed = schema.safeParse({ price: -5 });
    assert.equal(parsed.success, false);
    const mock = createMockHost("req-zod-1");
    filter.catch(parsed.error, mock.host);

    assert.equal(mock.getStatus(), 400);
    assert.equal(mock.getHeader("content-type"), "application/problem+json");
    assert.equal(mock.getBody()?.success, false);
    assert.equal(mock.getBody()?.error.code, "VALIDATION_ERROR");
    assert.equal(mock.getBody()?.error.requestId, "req-zod-1");
    assert.equal(mock.getBody()?.error.details?.[0]?.field, "price");
  });

  it("formats HttpException with status code and generated requestId", () => {
    const mock = createMockHost();
    filter.catch(new NotFoundException("Product not found"), mock.host);

    assert.equal(mock.getStatus(), 404);
    assert.equal(mock.getBody()?.success, false);
    assert.equal(mock.getBody()?.error.code, "NOT_FOUND");
    assert.equal(mock.getBody()?.error.message, "Product not found");
    assert.ok(mock.getBody()?.error.requestId.length);
  });

  it("formats Prisma P2002 unique constraint error as 409 CONFLICT", () => {
    const prismaErr = Object.assign(new Error("Unique constraint failed"), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
      meta: { target: ["slug"] },
    });
    const mock = createMockHost("req-prisma-1");
    filter.catch(prismaErr, mock.host);

    assert.equal(mock.getStatus(), 409);
    assert.equal(mock.getBody()?.error.code, "CONFLICT");
    assert.equal(mock.getBody()?.error.requestId, "req-prisma-1");
    assert.deepEqual(mock.getBody()?.error.details, [{ field: "slug", issue: "Must be unique" }]);
  });

  it("formats HttpException validation array as details", () => {
    const mock = createMockHost("req-http-1");
    filter.catch(new BadRequestException(["name must be a string"]), mock.host);

    assert.equal(mock.getStatus(), 400);
    assert.equal(mock.getBody()?.error.code, "BAD_REQUEST");
    assert.deepEqual(mock.getBody()?.error.details, [
      { field: "request", issue: "name must be a string" },
    ]);
  });
});
