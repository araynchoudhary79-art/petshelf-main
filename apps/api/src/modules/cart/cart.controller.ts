import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import {
  AddCartItemSchema,
  CartItemIdParamSchema,
  UpdateCartItemSchema,
  type AddCartItem,
  type CartItemIdParam,
  type UpdateCartItem,
} from "@petshelf/shared-types";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodBody, ZodParams } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { CartService, type CartView } from "./cart.service.js";
import {
  AddCartItemRequestDto,
  CartResponseDto,
  UpdateCartItemRequestDto,
} from "./dto/cart.openapi.dto.js";

@ApiTags("cart")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("cart")
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({ summary: "Get current user's cart grouped by seller" })
  @ApiEnvelopeResponse(CartResponseDto)
  getCart(@CurrentUser() user: AuthenticatedUser): Promise<CartView> {
    return this.cartService.getCart(user.userId);
  }

  @Post("items")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Add a variant to the cart (stock checked)" })
  @ApiBody({ type: AddCartItemRequestDto })
  @ApiEnvelopeResponse(CartResponseDto, { status: 201 })
  addItem(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(AddCartItemSchema) body: AddCartItem,
  ): Promise<CartView> {
    return this.cartService.addItem(user.userId, body.variantId, body.quantity);
  }

  @Patch("items/:itemId")
  @ApiOperation({ summary: "Update cart item quantity" })
  @ApiParam({ name: "itemId", example: "90000000-0000-4000-8000-000000000001" })
  @ApiBody({ type: UpdateCartItemRequestDto })
  @ApiEnvelopeResponse(CartResponseDto)
  updateItem(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(CartItemIdParamSchema) params: CartItemIdParam,
    @ZodBody(UpdateCartItemSchema) body: UpdateCartItem,
  ): Promise<CartView> {
    return this.cartService.updateItem(user.userId, params.itemId, body.quantity);
  }

  @Delete("items/:itemId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Remove an item from the cart" })
  @ApiParam({ name: "itemId", example: "90000000-0000-4000-8000-000000000001" })
  @ApiEnvelopeResponse(CartResponseDto)
  removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(CartItemIdParamSchema) params: CartItemIdParam,
  ): Promise<CartView> {
    return this.cartService.removeItem(user.userId, params.itemId);
  }
}
