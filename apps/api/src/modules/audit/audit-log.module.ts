import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogService } from "./audit-log.service.js";

@Module({
  imports: [InfraModule],
  providers: [AuditLogService],
  exports: [AuditLogService],
})
export class AuditLogModule {}
