import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { PrismaClient } from "@prisma/client";
import type { EnvConfigService } from "../src/config/env-config.service.js";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import type { AuthenticatedRequest } from "../src/modules/auth/auth.types.js";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../src/modules/auth/guards/roles.guard.js";
import { SellerOwnershipGuard } from "../src/modules/auth/guards/seller-ownership.guard.js";
import { PasswordService } from "../src/modules/auth/password.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";
import { createTestCity, createTestSeller } from "./helpers/test-factories.js";

const META = { ipAddress: "127.0.0.1", userAgent: "rbac-int-test" };

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let authService: AuthService;
let tokenService: TokenService;
let jwtGuard: JwtAuthGuard;
let sellerGuard: SellerOwnershipGuard;

function makeContext(opts: {
  authHeader?: string;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
}): { context: ExecutionContext; req: AuthenticatedRequest } {
  const req = {
    headers: opts.authHeader ? { authorization: opts.authHeader } : {},
    body: opts.body ?? {},
    params: opts.params ?? {},
  } as unknown as AuthenticatedRequest;
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  const envConfig = {
    nodeEnv: "test",
    jwtAccessSecret: "rbac_int_test_access_secret_more_than_32_characters_01",
  } as EnvConfigService;
  tokenService = new TokenService(envConfig);
  const passwordService = new PasswordService();
  const auditLogService = new AuditLogService(prismaService);
  authService = new AuthService(prismaService, passwordService, tokenService, auditLogService);
  jwtGuard = new JwtAuthGuard(tokenService, prismaService);
  sellerGuard = new SellerOwnershipGuard(prismaService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("RBAC & Seller Ownership integration (PostgreSQL 16)", () => {
  it("enforces /auth/me auth, inactive cutoff, role matrix, and strict seller ownership", async () => {
    const city = await createTestCity(prisma);
    const sellerA = await createTestSeller(prisma, city.id);
    const sellerB = await createTestSeller(prisma, city.id);

    const customerSession = await authService.register(
      {
        email: `cust-${randomUUID().slice(0, 8)}@petshelf.test`,
        password: "StrongPassword1",
        fullName: "Customer One",
      },
      META,
    );

    // 1. /auth/me unauthenticated -> 401
    await assert.rejects(
      () => jwtGuard.canActivate(makeContext({}).context),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // Valid JWT -> attaches req.user & returns sanitized profile
    const custCtx = makeContext({ authHeader: `Bearer ${customerSession.accessToken}` });
    assert.equal(await jwtGuard.canActivate(custCtx.context), true);
    assert.equal(custCtx.req.user?.userId, customerSession.user.id);
    const me = await authService.getMe(customerSession.user.id);
    assert.equal(me.email, customerSession.user.email);
    assert.equal("passwordHash" in me, false);

    // Deactivated user -> 403 immediately
    await prisma.user.update({
      where: { id: customerSession.user.id },
      data: { isActive: false },
    });
    await assert.rejects(
      () =>
        jwtGuard.canActivate(
          makeContext({ authHeader: `Bearer ${customerSession.accessToken}` }).context,
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    // 2. Role matrix
    const adminReflector = { getAllAndOverride: () => ["ADMIN"] } as unknown as Reflector;
    const adminRolesGuard = new RolesGuard(adminReflector);
    assert.throws(
      () => adminRolesGuard.canActivate(custCtx.context),
      (err: unknown) => err instanceof ForbiddenException,
    );

    // 3. Seller ownership / IDOR test
    const sellerAToken = tokenService.signAccessToken({
      id: sellerA.user.id,
      role: "SELLER",
    }).accessToken;
    const spoofBodyCtx = makeContext({
      authHeader: `Bearer ${sellerAToken}`,
      body: { sellerId: sellerB.seller.id },
    });
    assert.equal(await jwtGuard.canActivate(spoofBodyCtx.context), true);
    assert.equal(await sellerGuard.canActivate(spoofBodyCtx.context), true);
    assert.equal(spoofBodyCtx.req.seller?.sellerId, sellerA.seller.id);

    const mismatchParamCtx = makeContext({
      authHeader: `Bearer ${sellerAToken}`,
      params: { sellerId: sellerB.seller.id },
    });
    assert.equal(await jwtGuard.canActivate(mismatchParamCtx.context), true);
    await assert.rejects(
      () => sellerGuard.canActivate(mismatchParamCtx.context),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });
});
