import { Controller, Delete, Get, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import {
  AddWishlistItemSchema,
  WishlistProductIdParamSchema,
  type AddWishlistItemInput,
  type WishlistProductIdParam,
} from "@petshelf/shared-types";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodBody, ZodParams } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import {
  AddWishlistItemRequestDto,
  RemoveWishlistResponseDto,
  WishlistItemResponseDto,
} from "./dto/wishlist.openapi.dto.js";
import { WishlistService, type WishlistItemView } from "./wishlist.service.js";

@ApiTags("wishlist")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("wishlist")
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  @ApiOperation({ summary: "List current user's wishlisted products" })
  @ApiEnvelopeResponse(WishlistItemResponseDto, { isArray: true })
  list(@CurrentUser() user: AuthenticatedUser): Promise<WishlistItemView[]> {
    return this.wishlistService.list(user.userId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Add a product to the current user's wishlist (idempotent)" })
  @ApiBody({ type: AddWishlistItemRequestDto })
  @ApiEnvelopeResponse(WishlistItemResponseDto, { status: 201 })
  add(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(AddWishlistItemSchema) body: AddWishlistItemInput,
  ): Promise<WishlistItemView> {
    return this.wishlistService.add(user.userId, body.productId);
  }

  @Delete(":productId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Remove a product from the current user's wishlist" })
  @ApiParam({ name: "productId", example: "70000000-0000-4000-8000-000000000001" })
  @ApiEnvelopeResponse(RemoveWishlistResponseDto)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(WishlistProductIdParamSchema) params: WishlistProductIdParam,
  ): Promise<{ deleted: true; productId: string }> {
    return this.wishlistService.remove(user.userId, params.productId);
  }
}
