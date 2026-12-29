import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpException, HttpStatus, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import type { RedisService } from "../../infra/redis.service.js";
import type { RateLimitMetadata } from "../decorators/rate-limit.decorator.js";
import { InMemoryRateLimitStore, RateLimitGuard } from "./rate-limit.guard.js";

function createMockContext(
  ip: string,
  extraHeaders: Record<string, string> = {},
): {
  context: ExecutionContext;
  headers: Record<string, string>;
} {
  const headers: Record<string, string> = {};
  const req = {
    headers: extraHeaders,
    ip,
    socket: { remoteAddress: ip },
  };
  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
  };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;
  return { context, headers };
}

function createGuard(metadata: RateLimitMetadata | undefined): RateLimitGuard {
  const reflector = {
    getAllAndOverride: () => metadata,
  } as unknown as Reflector;
  const redis = {} as RedisService;
  const store = new InMemoryRateLimitStore();
  return new RateLimitGuard(reflector, redis, store);
}

describe("RateLimitGuard", () => {
  it("blocks the 6th request on the 'auth' tier with HTTP 429 and sets headers", async () => {
    const guard = createGuard("auth");
    for (let i = 1; i <= 5; i++) {
      const { context, headers } = createMockContext("10.0.0.1");
      assert.equal(await guard.canActivate(context), true);
      assert.equal(headers["X-RateLimit-Limit"], "5");
      assert.equal(headers["X-RateLimit-Remaining"], String(5 - i));
      assert.ok(headers["X-RateLimit-Reset"]);
    }

    const { context, headers } = createMockContext("10.0.0.1");
    await assert.rejects(
      async () => guard.canActivate(context),
      (err: unknown) => {
        assert.ok(err instanceof HttpException);
        assert.equal(err.getStatus(), HttpStatus.TOO_MANY_REQUESTS);
        const body = err.getResponse() as { code: string };
        assert.equal(body.code, "RATE_LIMIT_EXCEEDED");
        return true;
      },
    );
    assert.equal(headers["X-RateLimit-Remaining"], "0");
    assert.ok(headers["Retry-After"]);
  });

  it("enforces 'pincode' (30/min) and 'general' (100/min) independently per IP", async () => {
    const pincodeGuard = createGuard("pincode");
    for (let i = 0; i < 30; i++) {
      const { context } = createMockContext("10.0.0.2");
      assert.equal(await pincodeGuard.canActivate(context), true);
    }
    const { context: blockedPin } = createMockContext("10.0.0.2");
    await assert.rejects(async () => pincodeGuard.canActivate(blockedPin));

    const { context: otherIp } = createMockContext("10.0.0.3");
    assert.equal(await pincodeGuard.canActivate(otherIp), true);

    const generalGuard = createGuard(undefined);
    for (let i = 0; i < 100; i++) {
      const { context, headers } = createMockContext("10.0.0.2");
      assert.equal(await generalGuard.canActivate(context), true);
      assert.equal(headers["X-RateLimit-Limit"], "100");
    }
    const { context: blockedGen } = createMockContext("10.0.0.2");
    await assert.rejects(
      async () => generalGuard.canActivate(blockedGen),
      (err: unknown) =>
        err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it("ignores rotating spoofed X-Forwarded-For headers when req.ip is unchanged", async () => {
    const guard = createGuard("auth");
    for (let i = 1; i <= 5; i++) {
      const { context } = createMockContext("10.0.0.50", {
        "x-forwarded-for": `203.0.113.${i}`,
      });
      assert.equal(await guard.canActivate(context), true);
    }

    const { context: sixthSpoofed } = createMockContext("10.0.0.50", {
      "x-forwarded-for": "198.51.100.250",
    });
    await assert.rejects(
      async () => guard.canActivate(sixthSpoofed),
      (err: unknown) =>
        err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it("bypasses throttling when tier is 'none'", async () => {
    const guard = createGuard("none");
    const { context, headers } = createMockContext("10.0.0.4");
    assert.equal(await guard.canActivate(context), true);
    assert.equal(headers["X-RateLimit-Limit"], undefined);
  });
});
