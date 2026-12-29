import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { CreateReviewInput, ReviewsQuery, UserRole } from "@petshelf/shared-types";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";

export interface PublicReviewItem {
  id: string;
  productId: string;
  rating: number;
  title: string | null;
  comment: string | null;
  isVerifiedPurchase: boolean;
  reviewerName: string;
  createdAt: Date;
}

export interface PaginatedReviewsResponse {
  items: PublicReviewItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listForProduct(productId: string, query: ReviewsQuery): Promise<PaginatedReviewsResponse> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException({
        code: "PRODUCT_NOT_FOUND",
        message: "Product not found",
      });
    }

    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      this.prisma.review.count({ where: { productId } }),
      this.prisma.review.findMany({
        where: { productId },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
        select: {
          id: true,
          productId: true,
          rating: true,
          title: true,
          comment: true,
          isVerifiedPurchase: true,
          createdAt: true,
          user: {
            select: { fullName: true },
          },
        },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        productId: r.productId,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        isVerifiedPurchase: r.isVerifiedPurchase,
        reviewerName: r.user.fullName,
        createdAt: r.createdAt,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async createForProduct(
    productId: string,
    actor: { userId: string; role: UserRole },
    input: CreateReviewInput,
    ipAddress: string | null,
  ): Promise<PublicReviewItem> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException({
        code: "PRODUCT_NOT_FOUND",
        message: "Product not found",
      });
    }

    // Verified-purchase check: must have at least one DELIVERED sub-order containing this product
    const deliveredSubOrder = await this.prisma.subOrder.findFirst({
      where: {
        status: "DELIVERED",
        order: { userId: actor.userId },
        items: {
          some: {
            variant: { productId },
          },
        },
      },
      select: { id: true },
    });

    if (!deliveredSubOrder) {
      throw new ForbiddenException({
        code: "VERIFIED_PURCHASE_REQUIRED",
        message: "Only customers with a delivered order for this product can submit a review",
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.review.create({
          data: {
            userId: actor.userId,
            productId,
            subOrderId: deliveredSubOrder.id,
            rating: input.rating,
            title: input.title ?? null,
            comment: input.comment ?? null,
            isVerifiedPurchase: true,
          },
          select: {
            id: true,
            productId: true,
            rating: true,
            title: true,
            comment: true,
            isVerifiedPurchase: true,
            createdAt: true,
            user: { select: { fullName: true } },
          },
        });

        const aggregate = await tx.review.aggregate({
          where: { productId },
          _avg: { rating: true },
          _count: { rating: true },
        });

        const avgRating = Number((aggregate._avg.rating ?? 0).toFixed(2));
        const reviewCount = aggregate._count.rating;

        await tx.product.update({
          where: { id: productId },
          data: { avgRating, reviewCount },
        });

        await this.auditLogService.record(
          {
            actorId: actor.userId,
            actorRole: actor.role,
            action: "REVIEW_CREATED",
            entityType: "Review",
            entityId: created.id,
            metadata: { productId, rating: input.rating, subOrderId: deliveredSubOrder.id },
            ipAddress,
          },
          tx,
        );

        return {
          id: created.id,
          productId: created.productId,
          rating: created.rating,
          title: created.title,
          comment: created.comment,
          isVerifiedPurchase: created.isVerifiedPurchase,
          reviewerName: created.user.fullName,
          createdAt: created.createdAt,
        };
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException({
          code: "REVIEW_ALREADY_EXISTS",
          message: "You have already reviewed this product",
        });
      }
      throw err;
    }
  }
}
