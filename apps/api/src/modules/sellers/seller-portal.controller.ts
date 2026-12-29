import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import {
  ApiEnvelopeResponse,
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { SkipResponseEnvelope } from "../../common/interceptors/response-envelope.interceptor.js";
import { ZodBody, ZodParams, ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser, Roles } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import {
  CreateSellerProductSchema,
  CreateSellerServiceAreaDto,
  CreateSellerVariantSchema,
  PRODUCT_STATUSES,
  PayoutExportDto,
  SellerEarningsDto,
  SellerEarningsQuerySchema,
  SellerExportQuerySchema,
  SellerOnboardingRequestDto,
  SellerOnboardingSchema,
  SellerOnboardingStatusDto,
  SellerProductItemDto,
  SellerProductsQuerySchema,
  SellerProfileDto,
  SellerServiceAreaDto,
  SellerSubOrderDetailDto,
  SellerSubOrderSummaryDto,
  SellerSubOrdersQuerySchema,
  SellerUpdateSubOrderStatusSchema,
  SellerVariantInventoryResponseDto,
  SellerVariantItemDto,
  SUB_ORDER_STATUSES,
  ServiceAreaIdParamSchema,
  UpdateInventoryDto,
  UpdateSellerProductSchema,
  UpdateSellerProfileRequestDto,
  UpdateSellerProfileSchema,
  UpdateSellerVariantSchema,
  UpdateSubOrderStatusDto,
  UpdateVariantInventorySchema,
  UpsertSellerProductDto,
  UpsertSellerServiceAreasSchema,
  UpsertVariantDto,
  type CreateSellerProductInput,
  type CreateSellerVariantInput,
  type SellerEarningsQuery,
  type SellerExportQuery,
  type SellerOnboardingInput,
  type SellerProductsQuery,
  type SellerSubOrdersQuery,
  type SellerUpdateSubOrderStatusInput,
  type ServiceAreaIdParam,
  type UpdateSellerProductInput,
  type UpdateSellerProfileInput,
  type UpdateSellerVariantInput,
  type UpdateVariantInventoryInput,
  type UpsertSellerServiceAreasInput,
} from "./dto/seller-portal.openapi.dto.js";
import {
  SellerEarningsService,
  type SellerEarningsSummaryResponse,
} from "./seller-earnings.service.js";
import { SellerOrdersService } from "./seller-orders.service.js";
import { SellerProductsService } from "./seller-products.service.js";
import { SellerServiceAreasService } from "./seller-service-areas.service.js";
import { SellersService } from "./sellers.service.js";

@ApiTags("seller")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("seller")
export class SellerPortalController {
  constructor(
    private readonly sellersService: SellersService,
    private readonly serviceAreasService: SellerServiceAreasService,
    private readonly sellerProductsService: SellerProductsService,
    private readonly sellerOrdersService: SellerOrdersService,
    private readonly sellerEarningsService: SellerEarningsService,
  ) {}

  @Post("onboarding")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Submit seller onboarding and KYC application" })
  @ApiBody({ type: SellerOnboardingRequestDto })
  @ApiEnvelopeResponse(SellerProfileDto, { status: 201 })
  submitOnboarding(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SellerOnboardingSchema) body: SellerOnboardingInput,
    @Req() req: Request,
  ): Promise<SellerProfileDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.sellersService.submitOnboarding(user.userId, user.role, body, ipAddress);
  }

  @Get("onboarding/status")
  @ApiOperation({ summary: "Get current seller onboarding and KYC status" })
  @ApiEnvelopeResponse(SellerOnboardingStatusDto)
  getOnboardingStatus(@CurrentUser() user: AuthenticatedUser): Promise<SellerOnboardingStatusDto> {
    return this.sellersService.getOnboardingStatus(user.userId);
  }

  @Get("profile")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Get seller store profile" })
  @ApiEnvelopeResponse(SellerProfileDto)
  getProfile(@CurrentUser() user: AuthenticatedUser): Promise<SellerProfileDto> {
    return this.sellersService.getProfile(user.userId);
  }

  @Patch("profile")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Update seller store profile" })
  @ApiBody({ type: UpdateSellerProfileRequestDto })
  @ApiEnvelopeResponse(SellerProfileDto)
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(UpdateSellerProfileSchema) body: UpdateSellerProfileInput,
  ): Promise<SellerProfileDto> {
    return this.sellersService.updateProfile(user.userId, body);
  }

  @Get("service-areas")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "List seller serviceable PIN code areas" })
  @ApiEnvelopeResponse(SellerServiceAreaDto, { isArray: true })
  listServiceAreas(@CurrentUser() user: AuthenticatedUser): Promise<SellerServiceAreaDto[]> {
    return this.serviceAreasService.listServiceAreas(user.userId);
  }

  @Post("service-areas")
  @Roles("SELLER", "ADMIN")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Upsert serviceable PIN code areas for seller" })
  @ApiBody({ type: CreateSellerServiceAreaDto })
  @ApiEnvelopeResponse(SellerServiceAreaDto, { isArray: true, status: 201 })
  addServiceAreas(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(UpsertSellerServiceAreasSchema) body: UpsertSellerServiceAreasInput,
    @Req() req: Request,
  ): Promise<SellerServiceAreaDto[]> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.serviceAreasService.upsertServiceAreas(user.userId, body, user.role, ipAddress);
  }

  @Delete("service-areas/:id")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Remove a seller serviceable PIN code area" })
  @ApiParam({ name: "id" })
  removeServiceArea(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @Req() req: Request,
  ): Promise<{ deleted: true; id: string }> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.serviceAreasService.deleteServiceArea(user.userId, params.id, user.role, ipAddress);
  }

  @Get("products")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "List seller catalog products (paginated)" })
  @ApiQuery({ name: "status", required: false, enum: [...PRODUCT_STATUSES] })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(SellerProductItemDto)
  listProducts(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(SellerProductsQuerySchema) query: SellerProductsQuery,
  ): Promise<{ data: SellerProductItemDto[]; meta: PaginationMetaDto }> {
    return this.sellerProductsService.listProducts(user.userId, query);
  }

  @Post("products")
  @Roles("SELLER", "ADMIN")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a new seller product draft or submit for approval" })
  @ApiBody({ type: UpsertSellerProductDto })
  @ApiEnvelopeResponse(SellerProductItemDto, { status: 201 })
  createProduct(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateSellerProductSchema) body: CreateSellerProductInput,
    @Req() req: Request,
  ): Promise<SellerProductItemDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.sellerProductsService.createProduct(user.userId, user.role, body, ipAddress);
  }

  @Patch("products/:id")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Update a seller product" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpsertSellerProductDto })
  @ApiEnvelopeResponse(SellerProductItemDto)
  updateProduct(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @ZodBody(UpdateSellerProductSchema) body: UpdateSellerProductInput,
  ): Promise<SellerProductItemDto> {
    return this.sellerProductsService.updateProduct(user.userId, params.id, body);
  }

  @Delete("products/:id")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Archive (if ordered) or delete a seller product" })
  @ApiParam({ name: "id" })
  deleteProduct(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
  ): Promise<{ deleted: boolean; archived: boolean; id: string }> {
    return this.sellerProductsService.deleteProduct(user.userId, params.id);
  }

  @Post("products/:id/variants")
  @Roles("SELLER", "ADMIN")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Add a variant to a seller product" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpsertVariantDto })
  @ApiEnvelopeResponse(SellerVariantItemDto, { status: 201 })
  createVariant(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @ZodBody(CreateSellerVariantSchema) body: CreateSellerVariantInput,
  ): Promise<SellerVariantItemDto> {
    return this.sellerProductsService.createVariant(user.userId, params.id, body);
  }

  @Patch("variants/:id")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Update a product variant" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpsertVariantDto })
  @ApiEnvelopeResponse(SellerVariantItemDto)
  updateVariant(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @ZodBody(UpdateSellerVariantSchema) body: UpdateSellerVariantInput,
  ): Promise<SellerVariantItemDto> {
    return this.sellerProductsService.updateVariant(user.userId, params.id, body);
  }

  @Patch("variants/:id/inventory")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Update inventory quantity and optional pricing for a variant" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpdateInventoryDto })
  @ApiEnvelopeResponse(SellerVariantInventoryResponseDto)
  updateInventory(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @ZodBody(UpdateVariantInventorySchema) body: UpdateVariantInventoryInput,
    @Req() req: Request,
  ): Promise<SellerVariantInventoryResponseDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.sellerProductsService.updateVariantInventory(
      user.userId,
      user.role,
      params.id,
      body,
      ipAddress,
    );
  }

  @Get("sub-orders")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "List seller sub-orders (paginated)" })
  @ApiQuery({ name: "status", required: false, enum: [...SUB_ORDER_STATUSES] })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(SellerSubOrderSummaryDto)
  listSubOrders(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(SellerSubOrdersQuerySchema) query: SellerSubOrdersQuery,
  ): Promise<{ data: SellerSubOrderSummaryDto[]; meta: PaginationMetaDto }> {
    return this.sellerOrdersService.listSubOrders(user.userId, query);
  }

  @Get("sub-orders/:id")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Get seller sub-order detail" })
  @ApiParam({ name: "id" })
  @ApiEnvelopeResponse(SellerSubOrderDetailDto)
  getSubOrder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
  ): Promise<SellerSubOrderDetailDto> {
    return this.sellerOrdersService.getSubOrder(user.userId, params.id);
  }

  @Patch("sub-orders/:id/status")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Advance fulfillment status for a seller sub-order" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpdateSubOrderStatusDto })
  @ApiEnvelopeResponse(SellerSubOrderDetailDto)
  updateSubOrderStatus(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(ServiceAreaIdParamSchema) params: ServiceAreaIdParam,
    @ZodBody(SellerUpdateSubOrderStatusSchema) body: SellerUpdateSubOrderStatusInput,
    @Req() req: Request,
  ): Promise<SellerSubOrderDetailDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.sellerOrdersService.updateSubOrderStatus(
      user.userId,
      user.role,
      params.id,
      body,
      ipAddress,
    );
  }

  @Get("earnings")
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Get seller earnings and settlement summary" })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiEnvelopeResponse(SellerEarningsDto)
  getEarnings(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(SellerEarningsQuerySchema) query: SellerEarningsQuery,
  ): Promise<SellerEarningsSummaryResponse> {
    return this.sellerEarningsService.getEarnings(user.userId, query);
  }

  @Get("payouts/export")
  @SkipResponseEnvelope()
  @Roles("SELLER", "ADMIN")
  @ApiOperation({ summary: "Export seller payouts ledger as RFC 4180 CSV" })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiEnvelopeResponse(PayoutExportDto)
  async exportPayouts(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(SellerExportQuerySchema) query: SellerExportQuery,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, csv } = await this.sellerEarningsService.exportPayoutsCsv(user.userId, query);
    res
      .status(HttpStatus.OK)
      .setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader("Content-Disposition", `attachment; filename="${filename}"`)
      .send(csv);
  }
}
