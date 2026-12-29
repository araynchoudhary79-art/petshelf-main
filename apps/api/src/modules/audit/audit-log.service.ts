import { BadRequestException, Injectable } from "@nestjs/common";
import type { AuditLog, Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";
import { redactMetadata } from "./audit-log.redact.js";
import { createAuditLogInputSchema, type CreateAuditLogInput } from "./audit-log.schemas.js";

/**
 * Append-only audit logging service.
 *
 * Intentionally exposes only `record(...)`. Updates, deletes, and truncates
 * are disallowed both here and at the PostgreSQL layer via triggers.
 *
 * Auth/RBAC is not yet wired, so callers must pass actor and IP explicitly
 * from trusted server context (never from a request body).
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: CreateAuditLogInput, tx?: Prisma.TransactionClient): Promise<AuditLog> {
    const parsed = createAuditLogInputSchema.safeParse(input);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
        code: issue.code,
      }));
      throw new BadRequestException({
        code: "INVALID_AUDIT_LOG_INPUT",
        message: "Invalid audit log input",
        details,
      });
    }

    const data = parsed.data;
    const sanitizedMetadata = redactMetadata(data.metadata) as Prisma.InputJsonValue;
    const db = tx ?? this.prisma;

    return db.auditLog.create({
      data: {
        actorId: data.actorRole === "SYSTEM" ? null : (data.actorId ?? null),
        actorRole: data.actorRole,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId,
        metadata: sanitizedMetadata,
        ipAddress: data.ipAddress ?? null,
      },
    });
  }
}
