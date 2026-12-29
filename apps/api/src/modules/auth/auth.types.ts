import type { SellerKycStatus, UserRole } from "@petshelf/shared-types";
import type { Request } from "express";

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  jti: string;
}

export interface AuthenticatedSeller {
  sellerId: string;
  userId: string;
  kycStatus: SellerKycStatus;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  seller?: AuthenticatedSeller;
}
