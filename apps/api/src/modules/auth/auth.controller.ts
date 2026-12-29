import { Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiCookieAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  LoginSchema,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  RegisterSchema,
  type LoginInput,
  type PasswordResetConfirmInput,
  type PasswordResetRequestInput,
  type RegisterInput,
} from "@petshelf/shared-types";
import type { Request, Response } from "express";
import { RateLimit } from "../../common/decorators/rate-limit.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { CsrfGuard } from "../../common/guards/csrf.guard.js";
import { ZodBody } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "./auth.decorators.js";
import { AuthService, type AuthRequestMeta, type SanitizedUser } from "./auth.service.js";
import type { AuthenticatedUser } from "./auth.types.js";
import {
  AuthTokensResponseDto,
  ForgotPasswordRequestDto,
  LoginRequestDto,
  LogoutResponseDto,
  MessageResponseDto,
  RegisterRequestDto,
  ResetPasswordRequestDto,
  UserSummaryDto,
} from "./dto/auth.openapi.dto.js";
import { JwtAuthGuard } from "./guards/jwt-auth.guard.js";
import { REFRESH_COOKIE_NAME, TokenService } from "./token.service.js";

export interface AuthResponseBody {
  accessToken: string;
  expiresIn: number;
  user: SanitizedUser;
}

function getRequestMeta(req: Request): AuthRequestMeta {
  const userAgent =
    typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  return {
    ipAddress: req.ip ?? req.socket?.remoteAddress ?? null,
    userAgent,
  };
}

function getRefreshCookie(req: Request): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const raw = cookies?.[REFRESH_COOKIE_NAME];
  return typeof raw === "string" ? raw : undefined;
}

@ApiTags("auth")
@ApiStandardErrorResponses()
@RateLimit("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly tokenService: TokenService,
  ) {}

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Register a new customer account" })
  @ApiBody({ type: RegisterRequestDto })
  @ApiEnvelopeResponse(AuthTokensResponseDto, { status: 201, description: "Account created" })
  async register(
    @ZodBody(RegisterSchema) body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseBody> {
    const result = await this.authService.register(body, getRequestMeta(req));
    res.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      this.tokenService.getRefreshCookieOptions(),
    );
    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
    };
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Authenticate with email and password" })
  @ApiBody({ type: LoginRequestDto })
  @ApiEnvelopeResponse(AuthTokensResponseDto, { description: "Authenticated successfully" })
  async login(
    @ZodBody(LoginSchema) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseBody> {
    const result = await this.authService.login(body, getRequestMeta(req));
    res.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      this.tokenService.getRefreshCookieOptions(),
    );
    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
    };
  }

  @Post("refresh")
  @UseGuards(CsrfGuard)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth("refresh_token")
  @ApiOperation({ summary: "Rotate refresh cookie and issue a new 15m access token" })
  @ApiEnvelopeResponse(AuthTokensResponseDto, { description: "Token rotated" })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseBody> {
    try {
      const result = await this.authService.refresh(getRefreshCookie(req), getRequestMeta(req));
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        this.tokenService.getRefreshCookieOptions(),
      );
      return {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        user: result.user,
      };
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE_NAME, this.tokenService.getClearRefreshCookieOptions());
      throw err;
    }
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Request a password reset token (anti-enumeration)" })
  @ApiBody({ type: ForgotPasswordRequestDto })
  @ApiEnvelopeResponse(MessageResponseDto)
  forgotPassword(
    @ZodBody(PasswordResetRequestSchema) body: PasswordResetRequestInput,
    @Req() req: Request,
  ): Promise<{ message: string }> {
    return this.authService.requestPasswordReset(body, getRequestMeta(req));
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Reset password using a valid reset token" })
  @ApiBody({ type: ResetPasswordRequestDto })
  @ApiEnvelopeResponse(MessageResponseDto)
  resetPassword(
    @ZodBody(PasswordResetConfirmSchema) body: PasswordResetConfirmInput,
    @Req() req: Request,
  ): Promise<{ message: string }> {
    return this.authService.confirmPasswordReset(body, getRequestMeta(req));
  }

  @Post("password-reset/request")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Request a password reset token (anti-enumeration)" })
  @ApiBody({ type: ForgotPasswordRequestDto })
  @ApiEnvelopeResponse(MessageResponseDto)
  requestPasswordReset(
    @ZodBody(PasswordResetRequestSchema) body: PasswordResetRequestInput,
    @Req() req: Request,
  ): Promise<{ message: string }> {
    return this.authService.requestPasswordReset(body, getRequestMeta(req));
  }

  @Post("password-reset/confirm")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Confirm password reset with token and new password" })
  @ApiBody({ type: ResetPasswordRequestDto })
  @ApiEnvelopeResponse(MessageResponseDto)
  confirmPasswordReset(
    @ZodBody(PasswordResetConfirmSchema) body: PasswordResetConfirmInput,
    @Req() req: Request,
  ): Promise<{ message: string }> {
    return this.authService.confirmPasswordReset(body, getRequestMeta(req));
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Get the currently authenticated user profile" })
  @ApiEnvelopeResponse(UserSummaryDto)
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<SanitizedUser> {
    return this.authService.getMe(user.userId);
  }

  @Post("logout")
  @UseGuards(CsrfGuard)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth("refresh_token")
  @ApiOperation({ summary: "Revoke refresh token and clear refresh cookie" })
  @ApiEnvelopeResponse(LogoutResponseDto)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOut: true }> {
    await this.authService.logout(getRefreshCookie(req), getRequestMeta(req));
    res.clearCookie(REFRESH_COOKIE_NAME, this.tokenService.getClearRefreshCookieOptions());
    return { loggedOut: true };
  }
}
