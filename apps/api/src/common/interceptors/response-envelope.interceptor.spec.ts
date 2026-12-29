import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CallHandler, ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import { firstValueFrom, of } from "rxjs";
import { ResponseEnvelopeInterceptor } from "./response-envelope.interceptor.js";

const mockContext = {
  getHandler: () => ({}),
  getClass: () => ({}),
} as unknown as ExecutionContext;
const mockHandler = <T>(value: T): CallHandler<T> => ({ handle: () => of(value) });

function createInterceptor(skip = false): ResponseEnvelopeInterceptor<unknown> {
  const reflector = {
    getAllAndOverride: () => (skip ? true : undefined),
  } as unknown as Reflector;
  return new ResponseEnvelopeInterceptor<unknown>(reflector);
}

describe("ResponseEnvelopeInterceptor", () => {
  const interceptor = createInterceptor(false);

  it("wraps a plain payload in { success: true, data }", async () => {
    const result = await firstValueFrom(
      interceptor.intercept(mockContext, mockHandler({ id: "p1", name: "Collar" })),
    );
    assert.deepEqual(result, { success: true, data: { id: "p1", name: "Collar" } });
  });

  it("preserves pagination meta for { data, meta } payloads", async () => {
    const meta = { page: 1, limit: 20, total: 42, totalPages: 3 };
    const result = await firstValueFrom(
      interceptor.intercept(mockContext, mockHandler({ data: [{ id: "1" }], meta })),
    );
    assert.deepEqual(result, { success: true, data: [{ id: "1" }], meta });
  });

  it("does not double-wrap an existing success envelope", async () => {
    const existing = { success: true as const, data: { ok: true } };
    const result = await firstValueFrom(interceptor.intercept(mockContext, mockHandler(existing)));
    assert.deepEqual(result, existing);
  });

  it("bypasses envelope wrapping when @SkipResponseEnvelope() is set", async () => {
    const skipInterceptor = createInterceptor(true);
    const rawHealth = {
      status: "degraded",
      timestamp: "2026-12-26T00:00:00.000Z",
      uptimeSeconds: 10,
      checks: {
        postgres: { status: "up", latencyMs: 2 },
        redis: { status: "down", latencyMs: 2001 },
      },
    };
    const result = await firstValueFrom(
      skipInterceptor.intercept(mockContext, mockHandler(rawHealth)),
    );
    assert.deepEqual(result, rawHealth);
    assert.equal("success" in (result as Record<string, unknown>), false);
  });
});
