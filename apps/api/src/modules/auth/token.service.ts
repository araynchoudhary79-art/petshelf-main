import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { UserRole } from "@petshelf/shared-types";
import type { CookieOptions } from "express";
import jwt from "jsonwebtoken";
import { EnvConfigService } from "../../config/env-config.service.js";

export const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const REFRESH_COOKIE_NAME = "petshelf_refresh_token";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  jti: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class TokenService {
  constructor(private readonly envConfig: EnvConfigService) {}

  signAccessToken(user: { id: string; role: UserRole }): {
    accessToken: string;
    expiresIn: number;
    jti: string;
  } {
    const jti = randomUUID();
    const accessToken = jwt.sign(
      { sub: user.id, role: user.role, jti },
      this.envConfig.jwtAccessSecret,
      { algorithm: "HS256", expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    return { accessToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, jti };
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const decoded = jwt.verify(token, this.envConfig.jwtAccessSecret, {
        algorithms: ["HS256"],
      });
      if (
        typeof decoded !== "object" ||
        decoded === null ||
        typeof decoded.sub !== "string" ||
        typeof decoded.role !== "string" ||
        typeof decoded.jti !== "string"
      ) {
        throw new UnauthorizedException({
          code: "INVALID_ACCESS_TOKEN",
          message: "Invalid access token payload",
        });
      }
      return decoded as AccessTokenPayload;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException({
        code: "INVALID_ACCESS_TOKEN",
        message: "Access token is invalid or expired",
      });
    }
  }

  generateRefreshToken(): string {
    return randomBytes(48).toString("base64url");
  }

  hashRefreshToken(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex");
  }

  getRefreshCookieOptions(): CookieOptions {
    const isSecureEnv =
      this.envConfig.nodeEnv === "production" || this.envConfig.nodeEnv === "staging";
    return {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureEnv,
      path: REFRESH_COOKIE_PATH,
      maxAge: REFRESH_TOKEN_TTL_MS,
    };
  }

  getClearRefreshCookieOptions(): CookieOptions {
    const opts = this.getRefreshCookieOptions();
    return {
      httpOnly: opts.httpOnly,
      sameSite: opts.sameSite,
      secure: opts.secure,
      path: opts.path,
    };
  }
}
