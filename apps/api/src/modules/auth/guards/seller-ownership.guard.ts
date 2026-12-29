import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../../../infra/prisma.service.js";
import type { AuthenticatedRequest } from "../auth.types.js";

/**
 * Resolves the authenticated seller strictly from `req.user.userId` in Postgres.
 * Never trusts `req.body.sellerId`, `req.query.sellerId`, or request headers.
 * Rejects any `:sellerId` route parameter that does not match the caller's own seller ID.
 */
@Injectable()
export class SellerOwnershipGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!req.user) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }

    if (req.user.role !== "SELLER") {
      throw new ForbiddenException({
        code: "FORBIDDEN_ROLE",
        message: "Seller role is required to access this resource",
      });
    }

    const seller = await this.prisma.seller.findUnique({
      where: { userId: req.user.userId },
      select: { id: true, userId: true, kycStatus: true },
    });

    if (!seller) {
      throw new ForbiddenException({
        code: "SELLER_PROFILE_REQUIRED",
        message: "A seller profile is required to access this resource",
      });
    }

    const paramSellerId = (req.params as Record<string, string | undefined> | undefined)?.sellerId;
    if (typeof paramSellerId === "string" && paramSellerId !== seller.id) {
      throw new ForbiddenException({
        code: "SELLER_OWNERSHIP_MISMATCH",
        message: "Cannot access another seller's resource",
      });
    }

    req.seller = {
      sellerId: seller.id,
      userId: seller.userId,
      kycStatus: seller.kycStatus,
    };

    return true;
  }
}
