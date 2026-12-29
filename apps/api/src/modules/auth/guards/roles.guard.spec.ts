import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import type { UserRole } from "@petshelf/shared-types";
import type { AuthenticatedRequest } from "../auth.types.js";
import { RolesGuard } from "./roles.guard.js";

function createContext(role?: UserRole): ExecutionContext {
  const req = (role
    ? { user: { userId: "u1", role, jti: "j1" } }
    : {}) as unknown as AuthenticatedRequest;
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function createGuard(requiredRoles: UserRole[] | undefined): RolesGuard {
  const reflector = {
    getAllAndOverride: () => requiredRoles,
  } as unknown as Reflector;
  return new RolesGuard(reflector);
}

describe("RolesGuard", () => {
  it("allows access when no @Roles metadata is set", () => {
    assert.equal(createGuard(undefined).canActivate(createContext()), true);
  });

  it("allows access when user role matches required roles", () => {
    assert.equal(createGuard(["ADMIN", "SELLER"]).canActivate(createContext("SELLER")), true);
  });

  it("rejects CUSTOMER on ADMIN/SELLER route with 403", () => {
    assert.throws(
      () => createGuard(["ADMIN", "SELLER"]).canActivate(createContext("CUSTOMER")),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("rejects missing req.user with 401 when @Roles is set", () => {
    assert.throws(
      () => createGuard(["ADMIN"]).canActivate(createContext(undefined)),
      (err: unknown) => err instanceof UnauthorizedException,
    );
  });
});
