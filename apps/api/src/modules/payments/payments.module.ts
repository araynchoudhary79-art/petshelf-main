import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { LedgerModule } from "../ledger/ledger.module.js";
import { PaymentReconciliationJob } from "./jobs/payment-reconciliation.job.js";
import { PaymentsService } from "./payments.service.js";
import { HttpRazorpayGateway, RAZORPAY_GATEWAY } from "./razorpay.gateway.js";
import { WebhooksController } from "./webhooks.controller.js";

@Module({
  imports: [InfraModule, LedgerModule, AuditLogModule],
  controllers: [WebhooksController],
  providers: [
    { provide: RAZORPAY_GATEWAY, useClass: HttpRazorpayGateway },
    PaymentsService,
    PaymentReconciliationJob,
  ],
  exports: [PaymentsService, RAZORPAY_GATEWAY],
})
export class PaymentsModule {}
