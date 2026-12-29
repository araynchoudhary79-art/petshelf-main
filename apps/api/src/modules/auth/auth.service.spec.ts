import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from "@nestjs/common";
import { RegisterSchema } from "@petshelf/shared-types";
import type { RefreshToken, User } from "@prisma/client";
import type { EnvConfigService } from "../../config/env-config.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { AuthService } from "./auth.service.js";
import { PasswordService } from "./password.service.js";
import { TokenService } from "./token.service.js";

const META = { ipAddress: "127.0.0.1", userAgent: "node-test" };

function createInMemoryAuthHarness() {
  const users = new Map<string, User>();
  const tokens = new Map<string, RefreshToken>();
  const auditActions: string[] = [];
  let seq = 1;
  let tokenSeq = 1;

  const prisma = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    user: {
      create: async (args: { data: Partial<User> }): Promise<User> => {
        for (const existing of users.values()) {
          if (args.data.email && existing.email === args.data.email) {
            throw Object.assign(new Error("Unique constraint"), {
              code: "P2002",
              meta: { target: ["email"] },
            });
          }
        }
        const user: User = {
          id: `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`,
          email: args.data.email ?? null,
          phone: args.data.phone ?? null,
          passwordHash: args.data.passwordHash ?? "",
          fullName: args.data.fullName ?? "",
          role: args.data.role ?? "CUSTOMER",
          isActive: true,
          emailVerifiedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        users.set(user.id, user);
        return user;
      },
      findUnique: async (args: { where: { email?: string } }): Promise<User | null> => {
        for (const existing of users.values()) {
          if (args.where.email && existing.email === args.where.email) {
            return { ...existing };
          }
        }
        return null;
      },
      update: async (args: {
        where: { id: string };
        data: { failedLoginAttempts?: number | { increment: number }; lockedUntil?: Date | null };
      }): Promise<User> => {
        const user = users.get(args.where.id);
        if (!user) throw new Error("User not found");
        if (typeof args.data.failedLoginAttempts === "number") {
          user.failedLoginAttempts = args.data.failedLoginAttempts;
        } else if (args.data.failedLoginAttempts?.increment) {
          user.failedLoginAttempts += args.data.failedLoginAttempts.increment;
        }
        if (args.data.lockedUntil !== undefined) {
          user.lockedUntil = args.data.lockedUntil;
        }
        return { ...user };
      },
    },
    refreshToken: {
      create: async (args: {
        data: {
          userId: string;
          tokenHash: string;
          familyId: string;
          expiresAt: Date;
          ipAddress: string | null;
          userAgent: string | null;
        };
      }): Promise<RefreshToken> => {
        const row: RefreshToken = {
          id: `10000000-0000-4000-8000-${String(tokenSeq++).padStart(12, "0")}`,
          userId: args.data.userId,
          tokenHash: args.data.tokenHash,
          familyId: args.data.familyId,
          expiresAt: args.data.expiresAt,
          revokedAt: null,
          replacedByTokenId: null,
          ipAddress: args.data.ipAddress,
          userAgent: args.data.userAgent,
          createdAt: new Date(),
        };
        tokens.set(row.id, row);
        return { ...row };
      },
      findUnique: async (args: {
        where: { tokenHash: string };
      }): Promise<(RefreshToken & { user: User }) | null> => {
        for (const t of tokens.values()) {
          if (t.tokenHash === args.where.tokenHash) {
            const user = users.get(t.userId);
            if (!user) return null;
            return { ...t, user: { ...user } };
          }
        }
        return null;
      },
      update: async (args: {
        where: { id: string };
        data: { revokedAt?: Date; replacedByTokenId?: string };
      }): Promise<RefreshToken> => {
        const row = tokens.get(args.where.id);
        if (!row) throw new Error("Token not found");
        if (args.data.revokedAt !== undefined) row.revokedAt = args.data.revokedAt;
        if (args.data.replacedByTokenId !== undefined)
          row.replacedByTokenId = args.data.replacedByTokenId;
        return { ...row };
      },
      updateMany: async (args: {
        where: { id?: string; familyId?: string; revokedAt: null };
        data: { revokedAt: Date };
      }): Promise<{ count: number }> => {
        let count = 0;
        for (const row of tokens.values()) {
          if (args.where.id && row.id !== args.where.id) continue;
          if (args.where.familyId && row.familyId !== args.where.familyId) continue;
          if (row.revokedAt !== null) continue;
          row.revokedAt = args.data.revokedAt;
          count++;
        }
        return { count };
      },
    },
  };

  const auditLogService = {
    record: async (input: { action: string }) => {
      auditActions.push(input.action);
      return {};
    },
  } as unknown as AuditLogService;

  const envConfig = {
    nodeEnv: "test",
    jwtAccessSecret: "test_access_secret_with_more_than_32_characters_0001",
  } as EnvConfigService;

  const passwordService = new PasswordService();
  const tokenService = new TokenService(envConfig);
  const authService = new AuthService(
    prisma as unknown as PrismaService,
    passwordService,
    tokenService,
    auditLogService,
  );

  return { authService, tokenService, users, tokens, auditActions };
}

describe("AuthService", () => {
  it("registers a CUSTOMER, issues 15m JWT + opaque refresh token, and ignores role escalation", async () => {
    const { authService, auditActions, tokenService } = createInMemoryAuthHarness();
    const parsed = RegisterSchema.parse({
      email: "  USER@PetShelf.in ",
      password: "Password1",
      fullName: "Shahab Khan",
      phone: "9876543210",
      role: "ADMIN",
    });

    const session = await authService.register(parsed, META);
    assert.equal(session.user.email, "user@petshelf.in");
    assert.equal(session.user.role, "CUSTOMER");
    assert.equal(session.expiresIn, 900);
    assert.ok(session.refreshToken.length >= 64);
    assert.equal(tokenService.verifyAccessToken(session.accessToken).sub, session.user.id);
    assert.ok(auditActions.includes("AUTH_REGISTER"));
  });

  it("rejects duplicate email with 409 EMAIL_ALREADY_EXISTS", async () => {
    const { authService } = createInMemoryAuthHarness();
    const input = { email: "dup@petshelf.in", password: "Password1", fullName: "Dup User" };
    await authService.register(input, META);

    await assert.rejects(
      () => authService.register(input, META),
      (err: unknown) => err instanceof ConflictException,
    );
  });

  it("locks account for 15 minutes after 5 failed attempts and blocks even correct password", async () => {
    const { authService, users, auditActions } = createInMemoryAuthHarness();
    const session = await authService.register(
      { email: "lock@petshelf.in", password: "Password1", fullName: "Lock Test" },
      META,
    );

    for (let i = 1; i <= 4; i++) {
      await assert.rejects(
        () => authService.login({ email: "lock@petshelf.in", password: "WrongPassword1" }, META),
        (err: unknown) => err instanceof UnauthorizedException,
      );
    }

    await assert.rejects(
      () => authService.login({ email: "lock@petshelf.in", password: "WrongPassword1" }, META),
      (err: unknown) => err instanceof HttpException && err.getStatus() === HttpStatus.LOCKED,
    );
    assert.ok(auditActions.includes("AUTH_ACCOUNT_LOCKED"));

    await assert.rejects(
      () => authService.login({ email: "lock@petshelf.in", password: "Password1" }, META),
      (err: unknown) => err instanceof HttpException && err.getStatus() === HttpStatus.LOCKED,
    );
    assert.ok(auditActions.includes("AUTH_LOGIN_BLOCKED_LOCKED"));

    const stored = users.get(session.user.id);
    assert.ok(stored);
    stored.lockedUntil = new Date(Date.now() - 1000);

    const loggedIn = await authService.login(
      { email: "lock@petshelf.in", password: "Password1" },
      META,
    );
    assert.equal(loggedIn.user.id, session.user.id);
    assert.equal(stored.failedLoginAttempts, 0);
    assert.equal(stored.lockedUntil, null);
    assert.ok(auditActions.includes("AUTH_LOGIN_SUCCESS"));
  });

  it("rotates refresh tokens and revokes entire family on reuse", async () => {
    const { authService, auditActions } = createInMemoryAuthHarness();
    const s1 = await authService.register(
      { email: "rot@petshelf.in", password: "Password1", fullName: "Rotate User" },
      META,
    );

    const s2 = await authService.refresh(s1.refreshToken, META);
    assert.notEqual(s2.refreshToken, s1.refreshToken);
    assert.ok(auditActions.includes("AUTH_TOKEN_REFRESH"));

    // Replay old token -> reuse detection revokes entire family
    await assert.rejects(
      () => authService.refresh(s1.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );
    assert.ok(auditActions.includes("AUTH_REFRESH_REUSE_DETECTED"));

    // Newer token in the same family is now also revoked
    await assert.rejects(
      () => authService.refresh(s2.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );
  });

  it("rejects inactive user on login and refresh with 403", async () => {
    const { authService, users } = createInMemoryAuthHarness();
    const s1 = await authService.register(
      { email: "inactive@petshelf.in", password: "Password1", fullName: "Inactive User" },
      META,
    );
    const stored = users.get(s1.user.id);
    assert.ok(stored);
    stored.isActive = false;

    await assert.rejects(
      () => authService.login({ email: "inactive@petshelf.in", password: "Password1" }, META),
      (err: unknown) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      () => authService.refresh(s1.refreshToken, META),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("revokes active token on logout and is idempotent", async () => {
    const { authService, auditActions } = createInMemoryAuthHarness();
    const s1 = await authService.register(
      { email: "out@petshelf.in", password: "Password1", fullName: "Logout User" },
      META,
    );
    await authService.logout(s1.refreshToken, META);
    assert.ok(auditActions.includes("AUTH_LOGOUT"));

    await assert.rejects(
      () => authService.refresh(s1.refreshToken, META),
      (err: unknown) => err instanceof UnauthorizedException,
    );

    // Calling logout with no cookie is idempotent
    await authService.logout(undefined, META);
  });
});
