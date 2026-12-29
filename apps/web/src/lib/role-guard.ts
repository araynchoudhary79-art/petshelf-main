export type PortalRole = "CUSTOMER" | "SELLER" | "ADMIN";

export interface AuthSession {
  userId: string;
  role: PortalRole;
  email?: string;
}

export type RoleAccessResult =
  | { allowed: true }
  | { allowed: false; status: 401; reason: "UNAUTHENTICATED" }
  | { allowed: false; status: 403; reason: "FORBIDDEN" };

/**
 * Pure RBAC decision helper used by SellerRoleGuard and AdminRoleGuard.
 */
export function evaluateRoleAccess(
  requiredRole: "SELLER" | "ADMIN",
  session: AuthSession | null | undefined,
): RoleAccessResult {
  if (!session || !session.userId) {
    return { allowed: false, status: 401, reason: "UNAUTHENTICATED" };
  }
  if (session.role !== requiredRole) {
    return { allowed: false, status: 403, reason: "FORBIDDEN" };
  }
  return { allowed: true };
}
