import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import type {
  LoginInput,
  PasswordResetConfirmInput,
  PasswordResetRequestInput,
  RegisterInput,
  UserRole,
} from "@petshelf/shared-types";
import type { User } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import {
  NoopPasswordResetNotifier,
  PASSWORD_RESET_NOTIFIER,
  type PasswordResetNotifier,
} from "./password-reset-notifier.service.js";
import { PasswordService } from "./password.service.js";
import { REFRESH_TOKEN_TTL_MS, TokenService } from "./token.service.js";

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
export const PASSWORD_RESET_GENERIC_MESSAGE =
  "If an account exists for that email, a password reset link has been sent.";

export interface SanitizedUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface AuthSessionResult {
  accessToken: string;
  expiresIn: number;
  user: SanitizedUser;
  refreshToken: string;
}

export interface AuthRequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

function sanitizeUser(user: User): SanitizedUser {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

function isUniqueConstraintError(
  err: unknown,
): err is { code: string; meta?: { target?: unknown } } {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

@Injectable()
export class AuthService {
  private readonly passwordResetNotifier: PasswordResetNotifier;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly auditLogService: AuditLogService,
    @Optional()
    @Inject(PASSWORD_RESET_NOTIFIER)
    passwordResetNotifier?: PasswordResetNotifier,
  ) {
    this.passwordResetNotifier = passwordResetNotifier ?? new NoopPasswordResetNotifier();
  }

  async register(input: RegisterInput, meta: AuthRequestMeta): Promise<AuthSessionResult> {
    const passwordHash = await this.passwordService.hash(input.password);
    const rawRefreshToken = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            phone: input.phone ?? null,
            passwordHash,
            fullName: input.fullName,
            role: "CUSTOMER",
          },
        });

        await tx.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash,
            familyId,
            expiresAt,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
        });

        await this.auditLogService.record(
          {
            actorId: user.id,
            actorRole: "CUSTOMER",
            action: "AUTH_REGISTER",
            entityType: "User",
            entityId: user.id,
            metadata: { email: user.email, hasPhone: user.phone !== null },
            ipAddress: meta.ipAddress,
          },
          tx,
        );

        return user;
      });

      const { accessToken, expiresIn } = this.tokenService.signAccessToken({
        id: created.id,
        role: created.role,
      });

      return {
        accessToken,
        expiresIn,
        user: sanitizeUser(created),
        refreshToken: rawRefreshToken,
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        const target = Array.isArray(err.meta?.target) ? err.meta.target.join(",") : "";
        if (target.includes("phone")) {
          throw new ConflictException({
            code: "PHONE_ALREADY_EXISTS",
            message: "An account with this phone number already exists",
          });
        }
        throw new ConflictException({
          code: "EMAIL_ALREADY_EXISTS",
          message: "An account with this email already exists",
        });
      }
      throw err;
    }
  }

  async login(input: LoginInput, meta: AuthRequestMeta): Promise<AuthSessionResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user) {
      await this.passwordService.verifyDummy(input.password);
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      await this.auditLogService.record({
        actorId: user.id,
        actorRole: user.role,
        action: "AUTH_LOGIN_BLOCKED_LOCKED",
        entityType: "User",
        entityId: user.id,
        metadata: { lockedUntil: user.lockedUntil.toISOString() },
        ipAddress: meta.ipAddress,
      });
      throw new HttpException(
        {
          code: "ACCOUNT_LOCKED",
          message: "Account is temporarily locked due to too many failed login attempts",
        },
        HttpStatus.LOCKED,
      );
    }

    const isPasswordValid = await this.passwordService.verify(user.passwordHash, input.password);

    if (!isPasswordValid) {
      const lockoutExpired =
        user.lockedUntil !== null && user.lockedUntil.getTime() <= now.getTime();

      const lockedNow = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id: user.id },
          data: lockoutExpired
            ? { failedLoginAttempts: 1, lockedUntil: null }
            : { failedLoginAttempts: { increment: 1 } },
        });

        if (updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
          const lockedUntil = new Date(now.getTime() + LOCKOUT_DURATION_MS);
          await tx.user.update({
            where: { id: user.id },
            data: { lockedUntil },
          });
          await this.auditLogService.record(
            {
              actorId: user.id,
              actorRole: user.role,
              action: "AUTH_ACCOUNT_LOCKED",
              entityType: "User",
              entityId: user.id,
              metadata: {
                failedLoginAttempts: updated.failedLoginAttempts,
                lockedUntil: lockedUntil.toISOString(),
              },
              ipAddress: meta.ipAddress,
            },
            tx,
          );
          return true;
        }

        await this.auditLogService.record(
          {
            actorId: user.id,
            actorRole: user.role,
            action: "AUTH_LOGIN_FAILED",
            entityType: "User",
            entityId: user.id,
            metadata: { failedLoginAttempts: updated.failedLoginAttempts },
            ipAddress: meta.ipAddress,
          },
          tx,
        );
        return false;
      });

      if (lockedNow) {
        throw new HttpException(
          {
            code: "ACCOUNT_LOCKED",
            message: "Account is temporarily locked due to too many failed login attempts",
          },
          HttpStatus.LOCKED,
        );
      }

      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }

    if (!user.isActive) {
      throw new ForbiddenException({
        code: "ACCOUNT_INACTIVE",
        message: "Account is inactive or suspended",
      });
    }

    const rawRefreshToken = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const familyId = randomUUID();
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const resetUser = await tx.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          familyId,
          expiresAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          action: "AUTH_LOGIN_SUCCESS",
          entityType: "User",
          entityId: user.id,
          metadata: {},
          ipAddress: meta.ipAddress,
        },
        tx,
      );

      return resetUser;
    });

    const { accessToken, expiresIn } = this.tokenService.signAccessToken({
      id: updatedUser.id,
      role: updatedUser.role,
    });

    return {
      accessToken,
      expiresIn,
      user: sanitizeUser(updatedUser),
      refreshToken: rawRefreshToken,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: AuthRequestMeta,
  ): Promise<AuthSessionResult> {
    if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
      throw new UnauthorizedException({
        code: "MISSING_REFRESH_TOKEN",
        message: "Refresh token cookie is missing",
      });
    }

    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      throw new UnauthorizedException({
        code: "INVALID_REFRESH_TOKEN",
        message: "Refresh token is invalid",
      });
    }

    const now = new Date();

    // Reuse detection: token already revoked or rotated
    if (existing.revokedAt !== null || existing.replacedByTokenId !== null) {
      await this.revokeFamilyAndAudit(existing.familyId, existing.user, meta.ipAddress, now);
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_REUSED",
        message: "Refresh token reuse detected; session family revoked",
      });
    }

    if (existing.expiresAt.getTime() <= now.getTime()) {
      await this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: now },
      });
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_EXPIRED",
        message: "Refresh token has expired",
      });
    }

    if (!existing.user.isActive) {
      await this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: now },
      });
      throw new ForbiddenException({
        code: "ACCOUNT_INACTIVE",
        message: "Account is inactive or suspended",
      });
    }

    const newRawRefreshToken = this.tokenService.generateRefreshToken();
    const newTokenHash = this.tokenService.hashRefreshToken(newRawRefreshToken);
    const newExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

    const rotated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (claim.count === 0) {
        return null;
      }

      const nextToken = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newTokenHash,
          familyId: existing.familyId,
          expiresAt: newExpiresAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedByTokenId: nextToken.id },
      });

      await this.auditLogService.record(
        {
          actorId: existing.user.id,
          actorRole: existing.user.role,
          action: "AUTH_TOKEN_REFRESH",
          entityType: "User",
          entityId: existing.user.id,
          metadata: { familyId: existing.familyId },
          ipAddress: meta.ipAddress,
        },
        tx,
      );

      return nextToken;
    });

    if (!rotated) {
      await this.revokeFamilyAndAudit(existing.familyId, existing.user, meta.ipAddress, now);
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_REUSED",
        message: "Refresh token reuse detected; session family revoked",
      });
    }

    const { accessToken, expiresIn } = this.tokenService.signAccessToken({
      id: existing.user.id,
      role: existing.user.role,
    });

    return {
      accessToken,
      expiresIn,
      user: sanitizeUser(existing.user),
      refreshToken: newRawRefreshToken,
    };
  }

  async logout(rawRefreshToken: string | undefined, meta: AuthRequestMeta): Promise<void> {
    if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
      return;
    }

    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      return;
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (existing.revokedAt === null) {
        await tx.refreshToken.update({
          where: { id: existing.id },
          data: { revokedAt: now },
        });
      }

      await this.auditLogService.record(
        {
          actorId: existing.user.id,
          actorRole: existing.user.role,
          action: "AUTH_LOGOUT",
          entityType: "User",
          entityId: existing.user.id,
          metadata: { familyId: existing.familyId },
          ipAddress: meta.ipAddress,
        },
        tx,
      );
    });
  }

  async requestPasswordReset(
    input: PasswordResetRequestInput,
    meta: AuthRequestMeta,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !user.isActive || !user.email) {
      return { message: PASSWORD_RESET_GENERIC_MESSAGE };
    }

    const now = new Date();
    const rawToken = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(rawToken);
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          action: "AUTH_PASSWORD_RESET_REQUESTED",
          entityType: "User",
          entityId: user.id,
          metadata: { expiresAt: expiresAt.toISOString() },
          ipAddress: meta.ipAddress,
        },
        tx,
      );
    });

    await this.passwordResetNotifier.sendResetToken({
      email: user.email,
      token: rawToken,
      expiresAt,
    });

    return { message: PASSWORD_RESET_GENERIC_MESSAGE };
  }

  async confirmPasswordReset(
    input: PasswordResetConfirmInput,
    meta: AuthRequestMeta,
  ): Promise<{ message: string }> {
    const now = new Date();
    const tokenHash = this.tokenService.hashRefreshToken(input.token);
    const newPasswordHash = await this.passwordService.hash(input.newPassword);

    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record) {
      throw new BadRequestException({
        code: "INVALID_OR_EXPIRED_RESET_TOKEN",
        message: "Password reset token is invalid or has expired",
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.passwordResetToken.updateMany({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claim.count === 0) {
        return false;
      }

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await this.auditLogService.record(
        {
          actorId: record.user.id,
          actorRole: record.user.role,
          action: "AUTH_PASSWORD_RESET_COMPLETED",
          entityType: "User",
          entityId: record.user.id,
          metadata: {},
          ipAddress: meta.ipAddress,
        },
        tx,
      );

      return true;
    });

    if (!updated) {
      throw new BadRequestException({
        code: "INVALID_OR_EXPIRED_RESET_TOKEN",
        message: "Password reset token is invalid or has expired",
      });
    }

    return { message: "Password has been reset successfully." };
  }

  async getMe(userId: string): Promise<SanitizedUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException({
        code: "INVALID_ACCESS_TOKEN",
        message: "User not found",
      });
    }
    if (!user.isActive) {
      throw new ForbiddenException({
        code: "ACCOUNT_INACTIVE",
        message: "Account is inactive or suspended",
      });
    }
    return sanitizeUser(user);
  }

  private async revokeFamilyAndAudit(
    familyId: string,
    user: User,
    ipAddress: string | null,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: now },
      });

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          action: "AUTH_REFRESH_REUSE_DETECTED",
          entityType: "User",
          entityId: user.id,
          metadata: { familyId },
          ipAddress,
        },
        tx,
      );
    });
  }
}
