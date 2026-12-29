import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";
import { GlobalExceptionFilter } from "./common/filters/global-exception.filter.js";
import { RateLimitGuard } from "./common/guards/rate-limit.guard.js";
import { ResponseEnvelopeInterceptor } from "./common/interceptors/response-envelope.interceptor.js";
import { createPinoConfig } from "./common/logging/pino.config.js";
import { RequestIdMiddleware } from "./common/middleware/request-id.middleware.js";
import { validateEnv } from "./config/env.schema.js";
import { InfraModule } from "./infra/infra.module.js";
import { AddressesModule } from "./modules/addresses/addresses.module.js";
import { AdminModule } from "./modules/admin/admin.module.js";
import { AuditLogModule } from "./modules/audit/audit-log.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { CartModule } from "./modules/cart/cart.module.js";
import { CatalogModule } from "./modules/catalog/catalog.module.js";
import { CitiesModule } from "./modules/cities/cities.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { LedgerModule } from "./modules/ledger/ledger.module.js";
import { MediaModule } from "./modules/media/media.module.js";
import { NotificationsModule } from "./modules/notifications/notifications.module.js";
import { OrdersModule } from "./modules/orders/orders.module.js";
import { PaymentsModule } from "./modules/payments/payments.module.js";
import { ReviewsModule } from "./modules/reviews/reviews.module.js";
import { SearchModule } from "./modules/search/search.module.js";
import { SellersModule } from "./modules/sellers/sellers.module.js";
import { SettlementsModule } from "./modules/settlements/settlements.module.js";
import { WishlistModule } from "./modules/wishlist/wishlist.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    LoggerModule.forRoot(createPinoConfig()),
    InfraModule,
    AuditLogModule,
    AuthModule,
    AddressesModule,
    HealthModule,
    CitiesModule,
    MediaModule,
    CatalogModule,
    SearchModule,
    SellersModule,
    ReviewsModule,
    WishlistModule,
    CartModule,
    OrdersModule,
    LedgerModule,
    PaymentsModule,
    SettlementsModule,
    AdminModule,
    MediaModule,
    NotificationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes("{*path}");
  }
}
