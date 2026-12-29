import { SetMetadata, createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { UserRole } from "@petshelf/shared-types";
import type { AuthenticatedRequest, AuthenticatedSeller, AuthenticatedUser } from "./auth.types.js";

export const ROLES_KEY = "petshelf:roles";

export function Roles(...roles: UserRole[]): MethodDecorator & ClassDecorator {
  return SetMetadata(ROLES_KEY, roles);
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.user;
  },
);

export const CurrentSeller = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedSeller | undefined => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.seller;
  },
);
