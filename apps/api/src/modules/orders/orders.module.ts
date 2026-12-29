import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { CartModule } from "../cart/cart.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { CustomerOrdersService } from "./customer-orders.service.js";
import { OrdersController, SubOrdersController } from "./orders.controller.js";
import { OrdersService } from "./orders.service.js";
import { ReturnsService } from "./returns.service.js";

@Module({
  imports: [InfraModule, AuditLogModule, AuthModule, CartModule, PaymentsModule],
  controllers: [OrdersController, SubOrdersController],
  providers: [OrdersService, CustomerOrdersService, ReturnsService],
  exports: [OrdersService, CustomerOrdersService, ReturnsService],
})
export class OrdersModule {}
