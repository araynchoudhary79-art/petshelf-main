import { Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  CreateReviewSchema,
  ProductIdParamSchema,
  ReviewsQuerySchema,
  type CreateReviewInput,
  type ProductIdParam,
  type ReviewsQuery,
} from "@petshelf/shared-types";
import type { Request } from "express";
import {
  ApiEnvelopeResponse,
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodBody, ZodParams, ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { CreateReviewRequestDto, ReviewResponseDto } from "./dto/reviews.openapi.dto.js";
import {
  ReviewsService,
  type PaginatedReviewsResponse,
  type PublicReviewItem,
} from "./reviews.service.js";

@ApiTags("reviews")
@ApiStandardErrorResponses()
@Controller("products/:id/reviews")
export class ProductReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: "List paginated reviews for a product (public, no PII)" })
  @ApiParam({ name: "id", example: "70000000-0000-4000-8000-000000000001" })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(ReviewResponseDto)
  list(
    @ZodParams(ProductIdParamSchema) params: ProductIdParam,
    @ZodQuery(ReviewsQuerySchema) query: ReviewsQuery,
  ): Promise<PaginatedReviewsResponse> {
    return this.reviewsService.listForProduct(params.id, query);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Submit a verified-purchase review for a product" })
  @ApiParam({ name: "id", example: "70000000-0000-4000-8000-000000000001" })
  @ApiBody({ type: CreateReviewRequestDto })
  @ApiEnvelopeResponse(ReviewResponseDto, { status: 201 })
  create(
    @ZodParams(ProductIdParamSchema) params: ProductIdParam,
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateReviewSchema) body: CreateReviewInput,
    @Req() req: Request,
  ): Promise<PublicReviewItem> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.reviewsService.createForProduct(
      params.id,
      { userId: user.userId, role: user.role },
      body,
      ipAddress,
    );
  }
}
