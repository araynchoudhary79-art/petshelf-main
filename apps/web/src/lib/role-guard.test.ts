import { describe, expect, it } from "vitest";
import { evaluateRoleAccess } from "./role-guard";

describe("evaluateRoleAccess", () => {
  it("allows SELLER session for SELLER portal", () => {
    expect(evaluateRoleAccess("SELLER", { userId: "u-1", role: "SELLER" })).toEqual({
      allowed: true,
    });
  });

  it("allows ADMIN session for ADMIN portal", () => {
    expect(evaluateRoleAccess("ADMIN", { userId: "a-1", role: "ADMIN" })).toEqual({
      allowed: true,
    });
  });

  it("returns 401 when session is null or undefined", () => {
    expect(evaluateRoleAccess("SELLER", null)).toEqual({
      allowed: false,
      status: 401,
      reason: "UNAUTHENTICATED",
    });
    expect(evaluateRoleAccess("ADMIN", undefined)).toEqual({
      allowed: false,
      status: 401,
      reason: "UNAUTHENTICATED",
    });
  });

  it("returns 403 when CUSTOMER attempts to access SELLER portal", () => {
    expect(evaluateRoleAccess("SELLER", { userId: "c-1", role: "CUSTOMER" })).toEqual({
      allowed: false,
      status: 403,
      reason: "FORBIDDEN",
    });
  });

  it("returns 403 when SELLER attempts to access ADMIN portal", () => {
    expect(evaluateRoleAccess("ADMIN", { userId: "s-1", role: "SELLER" })).toEqual({
      allowed: false,
      status: 403,
      reason: "FORBIDDEN",
    });
  });
});
