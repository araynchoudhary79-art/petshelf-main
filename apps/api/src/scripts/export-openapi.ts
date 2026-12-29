import "reflect-metadata";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EnvConfigService } from "../config/env-config.service.js";
import { PrismaService } from "../infra/prisma.service.js";
import { RedisService } from "../infra/redis.service.js";
import { AddressesController } from "../modules/addresses/addresses.controller.js";
import { AddressesService } from "../modules/addresses/addresses.service.js";
import { AdminController } from "../modules/admin/admin.controller.js";
import { AdminAnalyticsService } from "../modules/admin/admin-analytics.service.js";
import { AdminAuditFraudService } from "../modules/admin/admin-audit-fraud.service.js";
import { AdminCatalogService } from "../modules/admin/admin-catalog.service.js";
import { AdminGeographyService } from "../modules/admin/admin-geography.service.js";
import { AdminOpsService } from "../modules/admin/admin-ops.service.js";
import { AdminRefundsService } from "../modules/admin/admin-refunds.service.js";
import { AdminSellersService } from "../modules/admin/admin-sellers.service.js";
import { AdminUsersService } from "../modules/admin/admin-users.service.js";
import { AuthController } from "../modules/auth/auth.controller.js";
import { AuthService } from "../modules/auth/auth.service.js";
import { TokenService } from "../modules/auth/token.service.js";
import { CartController } from "../modules/cart/cart.controller.js";
import { CartService } from "../modules/cart/cart.service.js";
import { BrandsService } from "../modules/catalog/brands.service.js";
import { CatalogController } from "../modules/catalog/catalog.controller.js";
import { CategoriesService } from "../modules/catalog/categories.service.js";
import { ProductsService } from "../modules/catalog/products.service.js";
import { CitiesController, ServiceabilityController } from "../modules/cities/cities.controller.js";
import { CitiesService } from "../modules/cities/cities.service.js";
import { ServiceabilityService } from "../modules/cities/serviceability.service.js";
import { HealthController } from "../modules/health/health.controller.js";
import { MediaController } from "../modules/media/media.controller.js";
import { MediaOptimizeService } from "../modules/media/media-optimize.service.js";
import { MediaPresignService } from "../modules/media/media-presign.service.js";
import { NotificationsController } from "../modules/notifications/notifications.controller.js";
import { CustomerOrdersService } from "../modules/orders/customer-orders.service.js";
import { OrdersController, SubOrdersController } from "../modules/orders/orders.controller.js";
import { OrdersService } from "../modules/orders/orders.service.js";
import { ReturnsService } from "../modules/orders/returns.service.js";
import { PaymentsService } from "../modules/payments/payments.service.js";
import { WebhooksController } from "../modules/payments/webhooks.controller.js";
import { ProductReviewsController } from "../modules/reviews/product-reviews.controller.js";
import { ReviewsController } from "../modules/reviews/reviews.controller.js";
import { ReviewsService } from "../modules/reviews/reviews.service.js";
import { SearchController } from "../modules/search/search.controller.js";
import { SEARCH_SERVICE } from "../modules/search/search.interface.js";
import { SellerEarningsService } from "../modules/sellers/seller-earnings.service.js";
import { SellerOrdersService } from "../modules/sellers/seller-orders.service.js";
import { SellerPortalController } from "../modules/sellers/seller-portal.controller.js";
import { SellerProductsService } from "../modules/sellers/seller-products.service.js";
import { SellerServiceAreasService } from "../modules/sellers/seller-service-areas.service.js";
import { SellersController } from "../modules/sellers/sellers.controller.js";
import { SellersService } from "../modules/sellers/sellers.service.js";
import { WishlistController } from "../modules/wishlist/wishlist.controller.js";
import { WishlistService } from "../modules/wishlist/wishlist.service.js";
import { buildOpenApiDocument } from "../swagger.js";

const stub = {};

/**
 * Offline module used exclusively to emit OpenAPI 3.1 metadata without
 * connecting to PostgreSQL, Redis, or requiring runtime secrets.
 */
@Module({
  controllers: [
    HealthController,
    AuthController,
    AddressesController,
    CitiesController,
    ServiceabilityController,
    CatalogController,
    SearchController,
    ReviewsController,
    ProductReviewsController,
    WishlistController,
    CartController,
    OrdersController,
    SubOrdersController,
    WebhooksController,
    SellersController,
    SellerPortalController,
    AdminController,
    MediaController,
    NotificationsController,
  ],
  providers: [
    { provide: EnvConfigService, useValue: stub },
    { provide: AdminSellersService, useValue: stub },
    { provide: AdminUsersService, useValue: stub },
    { provide: AdminCatalogService, useValue: stub },
    { provide: AdminRefundsService, useValue: stub },
    { provide: AdminGeographyService, useValue: stub },
    { provide: AdminOpsService, useValue: stub },
    { provide: AdminAnalyticsService, useValue: stub },
    { provide: AdminAuditFraudService, useValue: stub },
    { provide: PrismaService, useValue: stub },
    { provide: RedisService, useValue: stub },
    { provide: AuthService, useValue: stub },
    { provide: TokenService, useValue: stub },
    { provide: AddressesService, useValue: stub },
    { provide: CitiesService, useValue: stub },
    { provide: ServiceabilityService, useValue: stub },
    { provide: CategoriesService, useValue: stub },
    { provide: BrandsService, useValue: stub },
    { provide: ProductsService, useValue: stub },
    { provide: CartService, useValue: stub },
    { provide: OrdersService, useValue: stub },
    { provide: CustomerOrdersService, useValue: stub },
    { provide: ReturnsService, useValue: stub },
    { provide: PaymentsService, useValue: stub },
    { provide: ReviewsService, useValue: stub },
    { provide: SEARCH_SERVICE, useValue: stub },
    { provide: SellersService, useValue: stub },
    { provide: SellerServiceAreasService, useValue: stub },
    { provide: SellerProductsService, useValue: stub },
    { provide: SellerOrdersService, useValue: stub },
    { provide: SellerEarningsService, useValue: stub },
    { provide: MediaPresignService, useValue: stub },
    { provide: MediaOptimizeService, useValue: stub },
    { provide: WishlistService, useValue: stub },
  ],
})
class OpenApiSpecModule {}

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(OpenApiSpecModule, { logger: false });
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });
  const document = buildOpenApiDocument(app);
  const outPath = resolve(process.cwd(), "openapi.json");
  await writeFile(outPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await app.close();
}

void exportOpenApi();
