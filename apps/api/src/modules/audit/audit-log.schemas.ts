import { z } from "zod";
import { UserRoleSchema } from "@petshelf/shared-types";

export const SYSTEM_ACTOR_ROLE = "SYSTEM" as const;

export const AuditActorRoleSchema = z.union([UserRoleSchema, z.literal(SYSTEM_ACTOR_ROLE)]);
export type AuditActorRole = z.infer<typeof AuditActorRoleSchema>;

export const createAuditLogInputSchema = z
  .object({
    actorId: z.string().uuid().nullable().optional(),
    actorRole: AuditActorRoleSchema,
    action: z.string().trim().min(1, "action is required").max(120),
    entityType: z.string().trim().min(1, "entityType is required").max(100),
    entityId: z.string().trim().min(1, "entityId is required").max(128),
    metadata: z.record(z.string(), z.unknown()).default({}),
    ipAddress: z.string().trim().max(64).nullable().optional(),
  })
  .strip()
  .superRefine((input, ctx) => {
    if (input.actorRole === SYSTEM_ACTOR_ROLE) {
      if (input.actorId !== null && input.actorId !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["actorId"],
          message: "SYSTEM actions must not specify an actorId",
        });
      }
      return;
    }

    if (!input.actorId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["actorId"],
        message: "Human actor roles require a valid UUID actorId",
      });
    }
  });

export type CreateAuditLogInput = z.input<typeof createAuditLogInputSchema>;
export type ValidatedAuditLogInput = z.output<typeof createAuditLogInputSchema>;
