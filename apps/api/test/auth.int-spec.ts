import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import {
  ConflictException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import type { EnvConfigService } from "../src/config/env-config.service.js";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { PasswordService } from "../src/modules/auth/password.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";

const META = { ipAddress: "127.0.0.1", userAgent: "int-test" };

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let authService: AuthService;
let tokenService: TokenService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  const envConfig = {
    nodeEnv: "test",
    jwtAccessSecret: "int_test_access_secret_with_more_than_32_characters_001",
  } as EnvConfigService;
  const auditLogService = new AuditLogService(prismaService);
  const passwordService = new PasswordService();
  tokenService = new TokenService(envConfig);
  authService = new AuthService(prismaService, passwordService, tokenService, auditLogService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("AuthModule integration (PostgreSQL 16)", () => {
  it("runs register -> lockout -> rotation -> reuse family revocation -> logout & audit trail", async () => {
    const email = `auth-${randomUUID().slice(0, 8)}@petshelf.test`;
    const password = "StrongPassword1";

    // 1. Register -> 15m JWT + opaque refresh token hashed in DB
    const reg = await authService.register(
      { email, password, fullName: "Integration Tester" },
      META,
    );
    assert.equal(reg.user.email, email);
    assert.equal(reg.user.role, "CUSTOMER");
    assert.equal(reg.expiresIn, 900);
    assert.equal(tokenService.verifyAccessToken(reg.accessToken).sub, reg.user.id);

    const dbUser = await prisma.user.findUnique({ where: { id: reg.user.id } });
    assert.ok(dbUser);
    assert.ok(dbUser.passwordHash.startsWith("$argon2id$"));

    const dbToken = await prisma.refreshToken.findUnique({
      where: { tokenHash: tokenService.hashRefreshToken(reg.refreshToken) },
    });
    assert.ok(dbToken);
    assert.notEqual(dbToken.tokenHash, reg.refreshToken);

    // Duplicate email -> 409
    await assert.rejects(
      () => authService.register({ email, password, fullName: "Dup" }, META),
      (err: unknown) => err instanceof ConflictException,
    );

    // 2. Refresh rotation revokes old token and issues new token in same family
    const rotated = await authService.refresh(reg.refreshToken, META);
    assert.notEqual(rotated.refreshToken, reg.refreshToken);
    const oldAfterRotate = await prisma.refreshToken.findUnique({ where: { id: dbToken.id } });
    assert.ok(oldAfterRotate?.revokedAt);
    assert.ok(oldAfterRotate?.replacedByTokenId);

    // 3. Replaying old token revokes entire family (newer token also rejected)
    await assert.rejects(
      () => authService.refresh(reg.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );
    await assert.rejects(
      () => authService.refresh(rotated.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // 4. Login -> 5 failures -> locked -> expired unlock
    const loginSession = await authService.login({ email, password }, META);
    for (let i = 0; i < 4; i++) {
      await assert.rejects(
        () => authService.login({ email, password: "WrongPassword1" }, META),
        (err: unknown) => err instanceof UnauthorizedException,
      );
    }
    await assert.rejects(
      () => authService.login({ email, password: "WrongPassword1" }, META),
      (err: unknown) => err instanceof HttpException && err.getStatus() === HttpStatus.LOCKED,
    );
    await prisma.user.update({
      where: { id: reg.user.id },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await authService.login({ email, password }, META);

    // 5. Logout revokes active token
    await authService.logout(loginSession.refreshToken, META);
    await assert.rejects(
      () => authService.refresh(loginSession.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // 6. Verify audit_logs entries
    const audits = await prisma.auditLog.findMany({ where: { entityId: reg.user.id } });
    const actions = new Set(audits.map((a) => a.action));
    assert.ok(actions.has("AUTH_REGISTER"));
    assert.ok(actions.has("AUTH_TOKEN_REFRESH"));
    assert.ok(actions.has("AUTH_REFRESH_REUSE_DETECTED"));
    assert.ok(actions.has("AUTH_LOGIN_SUCCESS"));
    assert.ok(actions.has("AUTH_LOGIN_FAILED"));
    assert.ok(actions.has("AUTH_ACCOUNT_LOCKED"));
    assert.ok(actions.has("AUTH_LOGOUT"));
  });
});
