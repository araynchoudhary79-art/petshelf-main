import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { CsrfGuard } from "./csrf.guard.js";

function createContext(headers: Record<string, string>): ExecutionContext {
  const req = { headers };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function createGuard(allowedOrigins: string[] = ["https://petshelf.in"]): CsrfGuard {
  const envConfig = { corsAllowedOrigins: allowedOrigins } as EnvConfigService;
  return new CsrfGuard(envConfig);
}

describe("CsrfGuard", () => {
  it("allows request with valid X-Requested-With header and allowed Origin", () => {
    const guard = createGuard(["https://petshelf.in"]);
    const ctx = createContext({
      "x-requested-with": "XMLHttpRequest",
      origin: "https://petshelf.in",
    });
    assert.equal(guard.canActivate(ctx), true);
  });

  it("allows request with valid X-Requested-With header and no Origin/Referer", () => {
    const guard = createGuard(["https://petshelf.in"]);
    const ctx = createContext({ "x-requested-with": "XMLHttpRequest" });
    assert.equal(guard.canActivate(ctx), true);
  });

  it("rejects missing or wrong X-Requested-With header with 403 CSRF_VALIDATION_FAILED", () => {
    const guard = createGuard(["https://petshelf.in"]);
    for (const headers of [
      {},
      { "x-requested-with": "fetch" },
      { origin: "https://petshelf.in" },
    ]) {
      assert.throws(
        () => guard.canActivate(createContext(headers)),
        (err: unknown) => {
          if (!(err instanceof ForbiddenException)) return false;
          const body = err.getResponse() as { code?: string };
          return body.code === "CSRF_VALIDATION_FAILED";
        },
      );
    }
  });

  it("rejects disallowed Origin or Referer with 403 CSRF_VALIDATION_FAILED", () => {
    const guard = createGuard(["https://petshelf.in"]);
    assert.throws(
      () =>
        guard.canActivate(
          createContext({
            "x-requested-with": "XMLHttpRequest",
            origin: "https://evil.example.com",
          }),
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    assert.throws(
      () =>
        guard.canActivate(
          createContext({
            "x-requested-with": "XMLHttpRequest",
            referer: "https://evil.example.com/attack",
          }),
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("allows Referer whose origin matches allowlist and rejects malformed Referer", () => {
    const guard = createGuard(["https://petshelf.in"]);
    assert.equal(
      guard.canActivate(
        createContext({
          "x-requested-with": "XMLHttpRequest",
          referer: "https://petshelf.in/account",
        }),
      ),
      true,
    );
    assert.throws(
      () =>
        guard.canActivate(
          createContext({
            "x-requested-with": "XMLHttpRequest",
            referer: "not-a-valid-url",
          }),
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });
});
