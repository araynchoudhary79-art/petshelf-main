import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { LedgerReconciliationService } from "./ledger-reconciliation.service.js";
import { LedgerService } from "./ledger.service.js";

@Module({
  imports: [InfraModule],
  providers: [LedgerService, LedgerReconciliationService],
  exports: [LedgerService, LedgerReconciliationService],
})
export class LedgerModule {}
