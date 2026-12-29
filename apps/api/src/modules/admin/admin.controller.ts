import { Controller, Get, HttpCode, HttpStatus, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import {
  ApiEnvelopeResponse,
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { ZodBody, ZodParams, ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser, Roles } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { ReturnsService } from "../orders/returns.service.js";
import {
  AdminAnalyticsQuerySchema,
  AdminAnalyticsService,
  type AdminAnalyticsQuery,
} from "./admin-analytics.service.js";
import {
  AdminAuditFraudService,
  AdminFraudAlertsQuerySchema,
  type AdminFraudAlertsQuery,
} from "./admin-audit-fraud.service.js";
import { AdminCatalogService } from "./admin-catalog.service.js";
import { AdminGeographyService } from "./admin-geography.service.js";
import { AdminOpsService } from "./admin-ops.service.js";
import { AdminRefundsService } from "./admin-refunds.service.js";
import { AdminSellersService } from "./admin-sellers.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import {
  AdminAnalyticsDto,
  AdminAuditLogDto,
  AdminAuditLogsQuerySchema,
  AdminCategoryIdParamSchema,
  AdminCreateBrandDto,
  AdminCreateBrandSchema,
  AdminCreateCategoryDto,
  AdminCreateCategorySchema,
  AdminCreateCityDto,
  AdminCreateCitySchema,
  AdminCreatePincodeDto,
  AdminCreatePincodeSchema,
  AdminFraudAlertDto,
  AdminKycDecisionDto,
  AdminKycUpdateSchema,
  AdminModerateProductDto,
  AdminModerateProductSchema,
  AdminOrderItemDto,
  AdminOrdersQuerySchema,
  AdminOverviewDto,
  AdminProductIdParamSchema,
  AdminRefundBodySchema,
  AdminRefundRequestDto,
  AdminReturnDecisionDto,
  AdminReturnDecisionSchema,
  AdminSellerIdParamSchema,
  AdminSellerItemDto,
  AdminSellersQuerySchema,
  AdminSubOrderIdParamSchema,
  AdminUpdateCategorySchema,
  AdminUserIdParamSchema,
  AdminUserStatusDto,
  AdminUserStatusResponseDto,
  AdminUserStatusUpdateSchema,
  ORDER_STATUSES,
  SELLER_KYC_STATUSES,
  type AdminAuditLogsQuery,
  type AdminCategoryIdParam,
  type AdminCreateBrandInput,
  type AdminCreateCategoryInput,
  type AdminCreateCityInput,
  type AdminCreatePincodeInput,
  type AdminKycUpdateInput,
  type AdminModerateProductInput,
  type AdminOrdersQuery,
  type AdminProductIdParam,
  type AdminRefundBodyInput,
  type AdminReturnDecisionInput,
  type AdminSellerIdParam,
  type AdminSellersQuery,
  type AdminSubOrderIdParam,
  type AdminUpdateCategoryInput,
  type AdminUserIdParam,
  type AdminUserStatusUpdateInput,
} from "./dto/admin.openapi.dto.js";

@ApiTags("admin")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("ADMIN")
@Controller("admin")
export class AdminController {
  constructor(
    private readonly adminSellersService: AdminSellersService,
    private readonly adminUsersService: AdminUsersService,
    private readonly adminCatalogService: AdminCatalogService,
    private readonly adminRefundsService: AdminRefundsService,
    private readonly adminGeographyService: AdminGeographyService,
    private readonly adminOpsService: AdminOpsService,
    private readonly adminAnalyticsService: AdminAnalyticsService,
    private readonly adminAuditFraudService: AdminAuditFraudService,
    private readonly returnsService: ReturnsService,
  ) {}

  @Get("overview")
  @ApiOperation({ summary: "Get live admin marketplace overview counts and GMV" })
  @ApiEnvelopeResponse(AdminOverviewDto)
  getOverview(): Promise<AdminOverviewDto> {
    return this.adminOpsService.getOverview();
  }

  @Get("sellers")
  @ApiOperation({ summary: "List sellers for KYC and oversight (paginated)" })
  @ApiQuery({ name: "kycStatus", required: false, enum: [...SELLER_KYC_STATUSES] })
  @ApiQuery({ name: "cityId", required: false })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(AdminSellerItemDto)
  listSellers(
    @ZodQuery(AdminSellersQuerySchema) query: AdminSellersQuery,
  ): Promise<{ data: AdminSellerItemDto[]; meta: PaginationMetaDto }> {
    return this.adminSellersService.listSellers(query);
  }

  @Patch("sellers/:id/kyc")
  @ApiOperation({ summary: "Approve, reject, review, or suspend seller KYC" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminKycDecisionDto })
  @ApiEnvelopeResponse(AdminSellerItemDto)
  decideKyc(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminSellerIdParamSchema) params: AdminSellerIdParam,
    @ZodBody(AdminKycUpdateSchema) body: AdminKycUpdateInput,
    @Req() req: Request,
  ): Promise<AdminSellerItemDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminSellersService.updateKyc(admin.userId, params.id, body, ipAddress);
  }

  @Patch("users/:id/status")
  @ApiOperation({
    summary: "Activate or suspend a user account (revokes refresh tokens on suspend)",
  })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminUserStatusDto })
  @ApiEnvelopeResponse(AdminUserStatusResponseDto)
  updateUserStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminUserIdParamSchema) params: AdminUserIdParam,
    @ZodBody(AdminUserStatusUpdateSchema) body: AdminUserStatusUpdateInput,
    @Req() req: Request,
  ): Promise<AdminUserStatusResponseDto> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminUsersService.updateUserStatus(admin.userId, params.id, body, ipAddress);
  }

  @Patch("products/:id/moderate")
  @ApiOperation({ summary: "Moderate seller product listing (approve, reject, or archive)" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminModerateProductDto })
  moderateProduct(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminProductIdParamSchema) params: AdminProductIdParam,
    @ZodBody(AdminModerateProductSchema) body: AdminModerateProductInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminCatalogService.moderateProduct(admin.userId, params.id, body, ipAddress);
  }

  @Post("categories")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a pet category and invalidate categories cache" })
  @ApiBody({ type: AdminCreateCategoryDto })
  createCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodBody(AdminCreateCategorySchema) body: AdminCreateCategoryInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminCatalogService.createCategory(admin.userId, body, ipAddress);
  }

  @Patch("categories/:id")
  @ApiOperation({ summary: "Update a pet category and invalidate categories cache" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminCreateCategoryDto })
  updateCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminCategoryIdParamSchema) params: AdminCategoryIdParam,
    @ZodBody(AdminUpdateCategorySchema) body: AdminUpdateCategoryInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminCatalogService.updateCategory(admin.userId, params.id, body, ipAddress);
  }

  @Post("brands")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a pet brand and invalidate brands cache" })
  @ApiBody({ type: AdminCreateBrandDto })
  createBrand(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodBody(AdminCreateBrandSchema) body: AdminCreateBrandInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminCatalogService.createBrand(admin.userId, body, ipAddress);
  }

  @Post("cities")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a serviceable city (audited)" })
  @ApiBody({ type: AdminCreateCityDto })
  createCity(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodBody(AdminCreateCitySchema) body: AdminCreateCityInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminGeographyService.createCity(admin.userId, body, ipAddress);
  }

  @Post("pincodes")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a serviceable PIN code (audited)" })
  @ApiBody({ type: AdminCreatePincodeDto })
  createPincode(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodBody(AdminCreatePincodeSchema) body: AdminCreatePincodeInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminGeographyService.createPincode(admin.userId, body, ipAddress);
  }

  @Get("orders")
  @ApiOperation({ summary: "List marketplace orders (paginated, filterable)" })
  @ApiQuery({ name: "status", required: false, enum: [...ORDER_STATUSES] })
  @ApiQuery({ name: "sellerId", required: false })
  @ApiQuery({ name: "search", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(AdminOrderItemDto)
  listOrders(
    @ZodQuery(AdminOrdersQuerySchema) query: AdminOrdersQuery,
  ): Promise<{ data: AdminOrderItemDto[]; meta: PaginationMetaDto }> {
    return this.adminOpsService.listOrders(query);
  }

  @Post("sub-orders/:id/refund")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Initiate an admin refund for a sub-order with balanced ledger reversal",
  })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminRefundRequestDto })
  refundSubOrder(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminSubOrderIdParamSchema) params: AdminSubOrderIdParam,
    @ZodBody(AdminRefundBodySchema) body: AdminRefundBodyInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.adminRefundsService.refundSubOrder(admin.userId, params.id, body, ipAddress);
  }

  @Patch("returns/:id")
  @ApiOperation({ summary: "Approve, reject, or refund a return request" })
  @ApiParam({ name: "id" })
  @ApiBody({ type: AdminReturnDecisionDto })
  async decideReturn(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodParams(AdminSubOrderIdParamSchema) params: AdminSubOrderIdParam,
    @ZodBody(AdminReturnDecisionSchema) body: AdminReturnDecisionInput,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    if (body.status === "REFUNDED") {
      return this.adminRefundsService.refundSubOrder(
        admin.userId,
        params.id,
        {
          reason: body.notes ?? "Approved return refund",
          restoreStock: body.restoreStock ?? true,
        },
        ipAddress,
      );
    }
    return this.returnsService.decideReturn(
      admin.userId,
      params.id,
      { status: body.status, reason: body.notes },
      ipAddress,
    );
  }

  @Get("analytics")
  @ApiOperation({
    summary: "Get live marketplace GMV, city sales, categories, and return rate analytics",
  })
  @ApiEnvelopeResponse(AdminAnalyticsDto)
  getAnalytics(): Promise<AdminAnalyticsDto> {
    return this.adminOpsService.getAnalytics();
  }

  @Get("analytics/breakdown")
  @ApiOperation({
    summary: "Get filterable platform KPI breakdown using exact BigInt paise math",
  })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "cityId", required: false })
  getAnalyticsBreakdown(@ZodQuery(AdminAnalyticsQuerySchema) query: AdminAnalyticsQuery) {
    return this.adminAnalyticsService.getAnalytics(query);
  }

  @Get("fraud-alerts/detailed")
  @ApiOperation({
    summary: "Evaluate windowed seller refund/cancellation and customer order burst signals",
  })
  @ApiQuery({ name: "windowDays", required: false, type: Number, example: 30 })
  getDetailedFraudAlerts(@ZodQuery(AdminFraudAlertsQuerySchema) query: AdminFraudAlertsQuery) {
    return this.adminAuditFraudService.getFraudAlerts(query);
  }

  @Get("audit-logs")
  @ApiOperation({ summary: "List immutable admin & system audit logs (paginated, filterable)" })
  @ApiQuery({ name: "actorId", required: false })
  @ApiQuery({ name: "actorRole", required: false })
  @ApiQuery({ name: "action", required: false })
  @ApiQuery({ name: "entityType", required: false })
  @ApiQuery({ name: "from", required: false })
  @ApiQuery({ name: "to", required: false })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(AdminAuditLogDto)
  listAuditLogs(
    @ZodQuery(AdminAuditLogsQuerySchema) query: AdminAuditLogsQuery,
  ): Promise<{ data: AdminAuditLogDto[]; meta: PaginationMetaDto }> {
    return this.adminOpsService.listAuditLogs(query);
  }

  @Get("fraud-alerts")
  @ApiOperation({ summary: "List DB-backed fraud and operational risk alerts" })
  @ApiEnvelopeResponse(AdminFraudAlertDto, { isArray: true })
  listFraudAlerts(): Promise<AdminFraudAlertDto[]> {
    return this.adminOpsService.getFraudAlerts();
  }
}
