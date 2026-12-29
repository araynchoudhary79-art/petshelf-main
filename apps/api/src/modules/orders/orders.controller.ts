import { Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import {
  CheckoutSchema,
  OrderIdParamSchema,
  type CheckoutInput,
  type OrderIdParam,
} from "@petshelf/shared-types";
import type { Request, Response } from "express";
import {
  ApiEnvelopeResponse,
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { ZodBody, ZodParams, ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import type { RazorpayCheckoutDetails } from "../payments/payments.service.js";
import {
  CustomerOrdersService,
  type CustomerOrderDetailView,
  type CustomerOrderSummaryView,
} from "./customer-orders.service.js";
import {
  CancelOrderRequestDto,
  CheckoutRequestDto,
  CheckoutResponseDto,
  CreateReturnRequestDto,
  CreateReturnRequestSchema,
  CustomerCancelOrderSchema,
  CustomerOrdersQuerySchema,
  ORDER_SUB_STATUSES,
  OrderResponseDto,
  ReturnRequestResponseDto,
  SubOrderIdParamSchema,
  type CreateReturnRequestInput,
  type CustomerCancelOrderInput,
  type CustomerOrdersQuery,
  type SubOrderIdParam,
} from "./dto/orders.openapi.dto.js";
import { OrdersService, type OrderView } from "./orders.service.js";
import { ReturnsService } from "./returns.service.js";

@ApiTags("orders")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("orders")
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly customerOrdersService: CustomerOrdersService,
  ) {}

  @Post("checkout")
  @ApiHeader({
    name: "Idempotency-Key",
    required: true,
    description: "Mandatory UUID key preventing duplicate orders",
    schema: { type: "string", format: "uuid" },
  })
  @ApiOperation({ summary: "Create multi-vendor order atomically from current cart" })
  @ApiBody({ type: CheckoutRequestDto })
  @ApiEnvelopeResponse(CheckoutResponseDto, { status: 201 })
  async checkout(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CheckoutSchema) body: CheckoutInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderView & { razorpay: RazorpayCheckoutDetails }> {
    const rawKey = req.headers["idempotency-key"];
    const idempotencyKey = typeof rawKey === "string" ? rawKey : undefined;
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;

    const { order, razorpay, replayed } = await this.ordersService.checkout(
      { userId: user.userId, role: user.role },
      body,
      idempotencyKey,
      ipAddress,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return { ...order, razorpay };
  }

  @Get()
  @ApiOperation({ summary: "List current user's orders (paginated)" })
  @ApiQuery({ name: "status", required: false, enum: [...ORDER_SUB_STATUSES] })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(OrderResponseDto)
  listOrders(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(CustomerOrdersQuerySchema) query: CustomerOrdersQuery,
  ): Promise<{ data: CustomerOrderSummaryView[]; meta: PaginationMetaDto }> {
    return this.customerOrdersService.listOrders(user.userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a specific order owned by the current user" })
  @ApiParam({ name: "id", example: "a0000000-0000-4000-8000-000000000001" })
  @ApiEnvelopeResponse(OrderResponseDto)
  getOrder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(OrderIdParamSchema) params: OrderIdParam,
  ): Promise<CustomerOrderDetailView> {
    return this.customerOrdersService.getOrder(user.userId, params.id);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel unshipped sub-orders and restore stock" })
  @ApiParam({ name: "id", example: "a0000000-0000-4000-8000-000000000001" })
  @ApiBody({ type: CancelOrderRequestDto })
  @ApiEnvelopeResponse(OrderResponseDto)
  cancelOrder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(OrderIdParamSchema) params: OrderIdParam,
    @ZodBody(CustomerCancelOrderSchema) body: CustomerCancelOrderInput,
    @Req() req: Request,
  ): Promise<CustomerOrderDetailView> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.customerOrdersService.cancelOrder(
      user.userId,
      user.role,
      params.id,
      body,
      ipAddress,
    );
  }
}

@ApiTags("orders")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("sub-orders")
export class SubOrdersController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Post(":id/return")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Request a return on a delivered sub-order" })
  @ApiParam({ name: "id", example: "b0000000-0000-4000-8000-000000000001" })
  @ApiBody({ type: CreateReturnRequestDto })
  @ApiEnvelopeResponse(ReturnRequestResponseDto, { status: 201 })
  requestReturn(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(SubOrderIdParamSchema) params: SubOrderIdParam,
    @ZodBody(CreateReturnRequestSchema) body: CreateReturnRequestInput,
    @Req() req: Request,
  ): Promise<ReturnRequestResponseDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.returnsService.requestReturn(user.userId, user.role, params.id, body, ipAddress);
  }
}
