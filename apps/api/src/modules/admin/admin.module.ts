import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { LedgerModule } from "../ledger/ledger.module.js";
import { OrdersModule } from "../orders/orders.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { AdminAnalyticsService } from "./admin-analytics.service.js";
import { AdminAuditFraudService } from "./admin-audit-fraud.service.js";
import { AdminCatalogService } from "./admin-catalog.service.js";
import { AdminGeographyService } from "./admin-geography.service.js";
import { AdminOpsService } from "./admin-ops.service.js";
import { AdminRefundsService } from "./admin-refunds.service.js";
import { AdminSellersService } from "./admin-sellers.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import { AdminController } from "./admin.controller.js";

@Module({
  imports: [
    InfraModule,
    AuditLogModule,
    AuthModule,
    CatalogModule,
    LedgerModule,
    OrdersModule,
    PaymentsModule,
  ],
  controllers: [AdminController],
  providers: [
    AdminSellersService,
    AdminUsersService,
    AdminCatalogService,
    AdminRefundsService,
    AdminGeographyService,
    AdminOpsService,
    AdminAnalyticsService,
    AdminAuditFraudService,
  ],
  exports: [
    AdminSellersService,
    AdminUsersService,
    AdminCatalogService,
    AdminRefundsService,
    AdminGeographyService,
    AdminOpsService,
    AdminAnalyticsService,
    AdminAuditFraudService,
  ],
})
export class AdminModule {}
