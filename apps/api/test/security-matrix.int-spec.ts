import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { Controller, Get, Module, UseGuards, type INestApplication } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { GlobalExceptionFilter } from "../src/common/filters/global-exception.filter.js";
import { ResponseEnvelopeInterceptor } from "../src/common/interceptors/response-envelope.interceptor.js";
import { validateEnv } from "../src/config/env.schema.js";
import { InfraModule } from "../src/infra/infra.module.js";
import { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogModule } from "../src/modules/audit/audit-log.module.js";
import { Roles } from "../src/modules/auth/auth.decorators.js";
import { AuthModule } from "../src/modules/auth/auth.module.js";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../src/modules/auth/guards/roles.guard.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";

@Controller("test-rbac")
@UseGuards(JwtAuthGuard, RolesGuard)
class TestRbacController {
  @Get("customer")
  @Roles("CUSTOMER")
  customerOnly() {
    return { area: "customer" };
  }

  @Get("seller")
  @Roles("SELLER")
  sellerOnly() {
    return { area: "seller" };
  }

  @Get("admin")
  @Roles("ADMIN")
  adminOnly() {
    return { area: "admin" };
  }
}

function extractCookieValue(setCookieHeader: string | null, name: string): string | undefined {
  if (!setCookieHeader) return undefined;
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1];
}

let harness: PostgresTestHarness;
let app: INestApplication;
let baseUrl: string;
let prisma: PrismaService;
let tokenService: TokenService;

before(async () => {
  harness = await setupPostgresTestHarness();
  process.env.NODE_ENV = "test";
  process.env.PORT = "4000";
  process.env.DATABASE_URL = harness.databaseUrl;
  process.env.REDIS_URL = "redis://127.0.0.1:6379";
  process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
  process.env.JWT_ACCESS_SECRET = "sec_matrix_access_secret_more_than_32_characters_001";
  process.env.JWT_REFRESH_SECRET = "sec_matrix_refresh_secret_more_than_32_characters_002";
  process.env.ENCRYPTION_KEY_HEX =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  @Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: validateEnv,
      }),
      InfraModule,
      AuditLogModule,
      AuthModule,
    ],
    controllers: [TestRbacController],
    providers: [
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  })
  class SecurityMatrixTestModule {}

  app = await NestFactory.create(SecurityMatrixTestModule, { logger: false });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1");
  await app.listen(0, "127.0.0.1");

  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  prisma = app.get(PrismaService);
  tokenService = app.get(TokenService);
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (harness) {
    await harness.teardown();
  }
});

describe("HTTP Security Matrix (Auth, RBAC, CSRF, Lockout)", () => {
  it("enforces 401/403 role matrix across /auth/me and role-gated routes", async () => {
    const unauthMe = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(unauthMe.status, 401);

    const unauthAdmin = await fetch(`${baseUrl}/api/v1/test-rbac/admin`);
    assert.equal(unauthAdmin.status, 401);

    const mkUser = async (role: "CUSTOMER" | "SELLER" | "ADMIN") => {
      const user = await prisma.user.create({
        data: {
          email: `matrix-${role.toLowerCase()}-${randomUUID().slice(0, 8)}@petshelf.test`,
          passwordHash: "hash",
          fullName: `Role ${role}`,
          role,
        },
      });
      return tokenService.signAccessToken({ id: user.id, role }).accessToken;
    };

    const custToken = await mkUser("CUSTOMER");
    const sellerToken = await mkUser("SELLER");
    const adminToken = await mkUser("ADMIN");

    const check = async (path: string, token: string) =>
      fetch(`${baseUrl}/api/v1${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

    assert.equal((await check("/auth/me", custToken)).status, 200);
    assert.equal((await check("/test-rbac/customer", custToken)).status, 200);
    assert.equal((await check("/test-rbac/seller", custToken)).status, 403);
    assert.equal((await check("/test-rbac/admin", custToken)).status, 403);

    assert.equal((await check("/test-rbac/customer", sellerToken)).status, 403);
    assert.equal((await check("/test-rbac/seller", sellerToken)).status, 200);
    assert.equal((await check("/test-rbac/admin", sellerToken)).status, 403);

    assert.equal((await check("/test-rbac/customer", adminToken)).status, 403);
    assert.equal((await check("/test-rbac/seller", adminToken)).status, 403);
    assert.equal((await check("/test-rbac/admin", adminToken)).status, 200);
  });

  it("enforces CSRF header, cookie flags, refresh rotation, reuse revocation, and logout", async () => {
    const email = `csrf-${randomUUID().slice(0, 8)}@petshelf.test`;
    const password = "StrongPassword1";

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, fullName: "CSRF User" }),
    });
    assert.equal(regRes.status, 201);
    const regCookie = regRes.headers.get("set-cookie");
    assert.ok(regCookie);
    assert.ok(regCookie.includes("HttpOnly"));
    assert.ok(regCookie.includes("SameSite=Lax"));
    assert.ok(regCookie.includes("Path=/api/v1/auth"));
    const token1 = extractCookieValue(regCookie, "petshelf_refresh_token");
    assert.ok(token1);

    const noCsrf = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { Cookie: `petshelf_refresh_token=${token1}` },
    });
    assert.equal(noCsrf.status, 403);
    const noCsrfBody = (await noCsrf.json()) as { error: { code: string } };
    assert.equal(noCsrfBody.error.code, "CSRF_VALIDATION_FAILED");

    const badOrigin = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `petshelf_refresh_token=${token1}`,
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://evil.example.com",
      },
    });
    assert.equal(badOrigin.status, 403);

    const okRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `petshelf_refresh_token=${token1}`,
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://petshelf.in",
      },
    });
    assert.equal(okRefresh.status, 200);
    const token2 = extractCookieValue(
      okRefresh.headers.get("set-cookie"),
      "petshelf_refresh_token",
    );
    assert.ok(token2 && token2 !== token1);

    const replay = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `petshelf_refresh_token=${token1}`,
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://petshelf.in",
      },
    });
    assert.equal(replay.status, 401);
    const replayBody = (await replay.json()) as { error: { code: string } };
    assert.equal(replayBody.error.code, "REFRESH_TOKEN_REUSED");

    const afterReplay = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `petshelf_refresh_token=${token2}`,
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://petshelf.in",
      },
    });
    assert.equal(afterReplay.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    const token3 = extractCookieValue(loginRes.headers.get("set-cookie"), "petshelf_refresh_token");
    assert.ok(token3);

    const logoutNoCsrf = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { Cookie: `petshelf_refresh_token=${token3}` },
    });
    assert.equal(logoutNoCsrf.status, 403);

    const logoutOk = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: `petshelf_refresh_token=${token3}`,
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://petshelf.in",
      },
    });
    assert.equal(logoutOk.status, 200);
  });

  it("locks account over HTTP with 423 ACCOUNT_LOCKED after 5 failed logins", async () => {
    const email = `lock-http-${randomUUID().slice(0, 8)}@petshelf.test`;
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "StrongPassword1", fullName: "Lock User" }),
    });
    assert.equal(regRes.status, 201);

    for (let i = 1; i <= 4; i++) {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "WrongPassword1" }),
      });
      assert.equal(res.status, 401);
    }

    const fifth = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "WrongPassword1" }),
    });
    assert.equal(fifth.status, 423);
    const fifthBody = (await fifth.json()) as { error: { code: string } };
    assert.equal(fifthBody.error.code, "ACCOUNT_LOCKED");

    const sixth = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "StrongPassword1" }),
    });
    assert.equal(sixth.status, 423);
  });
});
