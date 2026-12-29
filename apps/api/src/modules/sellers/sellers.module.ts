import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { SellerEarningsService } from "./seller-earnings.service.js";
import { SellerOrdersService } from "./seller-orders.service.js";
import { SellerPortalController } from "./seller-portal.controller.js";
import { SellerProductsService } from "./seller-products.service.js";
import { SellerServiceAreasService } from "./seller-service-areas.service.js";
import { SellerSlaMonitorService } from "./seller-sla-monitor.service.js";
import { SellersController } from "./sellers.controller.js";
import { SellersService } from "./sellers.service.js";

@Module({
  imports: [InfraModule, AuditLogModule, AuthModule, CatalogModule, PaymentsModule],
  controllers: [SellersController, SellerPortalController],
  providers: [
    SellersService,
    SellerServiceAreasService,
    SellerProductsService,
    SellerOrdersService,
    SellerEarningsService,
    SellerSlaMonitorService,
  ],
  exports: [
    SellersService,
    SellerServiceAreasService,
    SellerProductsService,
    SellerOrdersService,
    SellerEarningsService,
    SellerSlaMonitorService,
  ],
})
export class SellersModule {}
