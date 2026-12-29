import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import type { EnvConfigService } from "../../../config/env-config.service.js";
import type { PrismaService } from "../../../infra/prisma.service.js";
import type { AuthenticatedRequest } from "../auth.types.js";
import { TokenService } from "../token.service.js";
import { JwtAuthGuard } from "./jwt-auth.guard.js";

function createContext(authHeader?: string): {
  context: ExecutionContext;
  req: AuthenticatedRequest;
} {
  const req = {
    headers: authHeader ? { authorization: authHeader } : {},
  } as unknown as AuthenticatedRequest;
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

function createGuard(userRow: { id: string; role: string; isActive: boolean } | null) {
  const envConfig = {
    nodeEnv: "test",
    jwtAccessSecret: "test_access_secret_with_more_than_32_characters_0001",
  } as EnvConfigService;
  const tokenService = new TokenService(envConfig);
  const prisma = {
    user: {
      findUnique: async () => userRow,
    },
  } as unknown as PrismaService;
  return { guard: new JwtAuthGuard(tokenService, prisma), tokenService };
}

describe("JwtAuthGuard", () => {
  it("attaches req.user for a valid Bearer token and active user", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const { guard, tokenService } = createGuard({ id: userId, role: "CUSTOMER", isActive: true });
    const { accessToken, jti } = tokenService.signAccessToken({ id: userId, role: "CUSTOMER" });
    const { context, req } = createContext(`Bearer ${accessToken}`);

    assert.equal(await guard.canActivate(context), true);
    assert.deepEqual(req.user, { userId, role: "CUSTOMER", jti });
  });

  it("rejects missing or non-Bearer Authorization header with 401", async () => {
    const { guard } = createGuard(null);
    await assert.rejects(
      () => guard.canActivate(createContext().context),
      (err: unknown) => err instanceof UnauthorizedException,
    );
    await assert.rejects(
      () => guard.canActivate(createContext("Basic abc123").context),
      (err: unknown) => err instanceof UnauthorizedException,
    );
  });

  it("rejects tampered JWT with 401", async () => {
    const { guard } = createGuard(null);
    await assert.rejects(
      () => guard.canActivate(createContext("Bearer invalid.jwt.token").context),
      (err: unknown) => err instanceof UnauthorizedException,
    );
  });

  it("rejects inactive user with 403 ACCOUNT_INACTIVE", async () => {
    const userId = "22222222-2222-4222-8222-222222222222";
    const { guard, tokenService } = createGuard({ id: userId, role: "CUSTOMER", isActive: false });
    const { accessToken } = tokenService.signAccessToken({ id: userId, role: "CUSTOMER" });
    const { context } = createContext(`Bearer ${accessToken}`);

    await assert.rejects(
      () => guard.canActivate(context),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });
});
