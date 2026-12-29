import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UnauthorizedException } from "@nestjs/common";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_COOKIE_PATH, TokenService } from "./token.service.js";

function createTokenService(nodeEnv: "development" | "production" = "development"): TokenService {
  const envConfig = {
    nodeEnv,
    jwtAccessSecret: "test_access_secret_with_more_than_32_characters_0001",
  } as EnvConfigService;
  return new TokenService(envConfig);
}

describe("TokenService", () => {
  it("signs and verifies a 15m JWT access token with sub, role, and jti", () => {
    const service = createTokenService();
    const { accessToken, expiresIn, jti } = service.signAccessToken({
      id: "11111111-1111-4111-8111-111111111111",
      role: "CUSTOMER",
    });

    assert.equal(expiresIn, ACCESS_TOKEN_TTL_SECONDS);
    const payload = service.verifyAccessToken(accessToken);
    assert.equal(payload.sub, "11111111-1111-4111-8111-111111111111");
    assert.equal(payload.role, "CUSTOMER");
    assert.equal(payload.jti, jti);
    assert.ok(payload.exp && payload.iat);
    assert.equal(payload.exp - payload.iat, 900);
  });

  it("rejects tampered or invalid JWT access tokens", () => {
    const service = createTokenService();
    const { accessToken } = service.signAccessToken({
      id: "11111111-1111-4111-8111-111111111111",
      role: "CUSTOMER",
    });
    const tampered = `${accessToken.slice(0, -2)}xx`;
    assert.throws(
      () => service.verifyAccessToken(tampered),
      (err: unknown) => err instanceof UnauthorizedException,
    );
  });

  it("generates opaque refresh tokens and hashes them deterministically with SHA-256", () => {
    const service = createTokenService();
    const raw = service.generateRefreshToken();
    assert.ok(raw.length >= 64);
    const hash1 = service.hashRefreshToken(raw);
    const hash2 = service.hashRefreshToken(raw);
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64);
    assert.notEqual(hash1, raw);
  });

  it("sets secure cookie flag in production and HttpOnly SameSite=Lax always", () => {
    const devOpts = createTokenService("development").getRefreshCookieOptions();
    assert.equal(devOpts.httpOnly, true);
    assert.equal(devOpts.sameSite, "lax");
    assert.equal(devOpts.path, REFRESH_COOKIE_PATH);
    assert.equal(devOpts.secure, false);

    const prodOpts = createTokenService("production").getRefreshCookieOptions();
    assert.equal(prodOpts.secure, true);
  });
});
