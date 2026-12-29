import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import type { UserRole } from "@petshelf/shared-types";
import type { PrismaService } from "../../../infra/prisma.service.js";
import type { AuthenticatedRequest } from "../auth.types.js";
import { SellerOwnershipGuard } from "./seller-ownership.guard.js";

function createContext(opts: {
  user?: { userId: string; role: UserRole; jti: string };
  body?: Record<string, unknown>;
  params?: Record<string, string>;
}): { context: ExecutionContext; req: AuthenticatedRequest } {
  const req = {
    user: opts.user,
    body: opts.body ?? {},
    params: opts.params ?? {},
  } as unknown as AuthenticatedRequest;
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

function createGuard(sellerRow: { id: string; userId: string; kycStatus: string } | null) {
  const prisma = {
    seller: {
      findUnique: async () => sellerRow,
    },
  } as unknown as PrismaService;
  return new SellerOwnershipGuard(prisma);
}

describe("SellerOwnershipGuard", () => {
  it("resolves sellerId strictly from req.user.userId and ignores body.sellerId spoof", async () => {
    const sellerA = { id: "seller-a", userId: "user-a", kycStatus: "APPROVED" };
    const guard = createGuard(sellerA);
    const { context, req } = createContext({
      user: { userId: "user-a", role: "SELLER", jti: "j1" },
      body: { sellerId: "seller-b-spoofed" },
    });

    assert.equal(await guard.canActivate(context), true);
    assert.deepEqual(req.seller, {
      sellerId: "seller-a",
      userId: "user-a",
      kycStatus: "APPROVED",
    });
  });

  it("rejects :sellerId route param mismatch with 403", async () => {
    const guard = createGuard({ id: "seller-a", userId: "user-a", kycStatus: "APPROVED" });
    const { context } = createContext({
      user: { userId: "user-a", role: "SELLER", jti: "j1" },
      params: { sellerId: "seller-b" },
    });

    await assert.rejects(
      () => guard.canActivate(context),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("rejects missing req.user with 401 and non-SELLER role with 403", async () => {
    const guard = createGuard(null);
    await assert.rejects(
      () => guard.canActivate(createContext({}).context),
      (err: unknown) => err instanceof UnauthorizedException,
    );
    await assert.rejects(
      () =>
        guard.canActivate(
          createContext({ user: { userId: "u1", role: "CUSTOMER", jti: "j1" } }).context,
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("rejects SELLER without a DB seller profile with 403", async () => {
    const guard = createGuard(null);
    const { context } = createContext({
      user: { userId: "user-no-profile", role: "SELLER", jti: "j1" },
    });

    await assert.rejects(
      () => guard.canActivate(context),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });
});
