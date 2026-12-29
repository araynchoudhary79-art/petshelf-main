import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { LedgerModule } from "../ledger/ledger.module.js";
import { SettlementsJob } from "./settlements.job.js";
import { SettlementsService } from "./settlements.service.js";

@Module({
  imports: [InfraModule, LedgerModule, AuditLogModule],
  providers: [SettlementsService, SettlementsJob],
  exports: [SettlementsService],
})
export class SettlementsModule {}
