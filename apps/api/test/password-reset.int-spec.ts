import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import type { EnvConfigService } from "../src/config/env-config.service.js";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { AuthService, PASSWORD_RESET_GENERIC_MESSAGE } from "../src/modules/auth/auth.service.js";
import type { PasswordResetNotifier } from "../src/modules/auth/password-reset-notifier.service.js";
import { PasswordService } from "../src/modules/auth/password.service.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";

const META = { ipAddress: "127.0.0.1", userAgent: "pw-reset-int" };

let harness: PostgresTestHarness;
let prisma: PrismaClient;
let authService: AuthService;
let capturedToken: string | undefined;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  const envConfig = {
    nodeEnv: "test",
    jwtAccessSecret: "pw_reset_int_secret_with_more_than_32_characters_0001",
  } as EnvConfigService;
  const notifier: PasswordResetNotifier = {
    sendResetToken: async ({ token }) => {
      capturedToken = token;
    },
  };
  authService = new AuthService(
    prismaService,
    new PasswordService(),
    new TokenService(envConfig),
    new AuditLogService(prismaService),
    notifier,
  );
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("Password reset integration (PostgreSQL 16)", () => {
  it("runs anti-enumeration request -> confirm -> revokes refresh -> old password fails -> replay 400", async () => {
    const email = `reset-${randomUUID().slice(0, 8)}@petshelf.test`;
    const oldPassword = "OldPassword1";
    const newPassword = "NewPassword2";

    const reg = await authService.register(
      { email, password: oldPassword, fullName: "Reset User" },
      META,
    );

    // Anti-enumeration: unknown email returns identical response
    const unknownRes = await authService.requestPasswordReset(
      { email: "ghost@petshelf.test" },
      META,
    );
    assert.equal(unknownRes.message, PASSWORD_RESET_GENERIC_MESSAGE);
    assert.equal(capturedToken, undefined);

    // Known email returns identical message and dispatches token via notifier
    const knownRes = await authService.requestPasswordReset({ email }, META);
    assert.equal(knownRes.message, PASSWORD_RESET_GENERIC_MESSAGE);
    const token = capturedToken as string | undefined;
    assert.ok(token && token.length >= 32);

    await authService.confirmPasswordReset({ token, newPassword }, META);

    // Old refresh token is revoked -> 401
    await assert.rejects(
      () => authService.refresh(reg.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // Old password fails -> 401
    await assert.rejects(
      () => authService.login({ email, password: oldPassword }, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // New password succeeds
    const loggedIn = await authService.login({ email, password: newPassword }, META);
    assert.equal(loggedIn.user.id, reg.user.id);

    // Replaying reset token fails -> 400
    await assert.rejects(
      () => authService.confirmPasswordReset({ token, newPassword: "AnotherPassword3" }, META),
      (err: unknown) => err instanceof BadRequestException,
    );

    // Audit trail recorded
    const audits = await prisma.auditLog.findMany({ where: { entityId: reg.user.id } });
    const actions = new Set(audits.map((a) => a.action));
    assert.ok(actions.has("AUTH_PASSWORD_RESET_REQUESTED"));
    assert.ok(actions.has("AUTH_PASSWORD_RESET_COMPLETED"));
  });
});
