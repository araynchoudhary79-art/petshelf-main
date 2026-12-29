import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { JwtAuthGuard } from "./guards/jwt-auth.guard.js";
import { RolesGuard } from "./guards/roles.guard.js";
import { SellerOwnershipGuard } from "./guards/seller-ownership.guard.js";
import {
  NoopPasswordResetNotifier,
  PASSWORD_RESET_NOTIFIER,
} from "./password-reset-notifier.service.js";
import { PasswordService } from "./password.service.js";
import { TokenService } from "./token.service.js";

@Module({
  imports: [InfraModule, AuditLogModule],
  controllers: [AuthController],
  providers: [
    PasswordService,
    TokenService,
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    SellerOwnershipGuard,
    { provide: PASSWORD_RESET_NOTIFIER, useClass: NoopPasswordResetNotifier },
  ],
  exports: [
    PasswordService,
    TokenService,
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    SellerOwnershipGuard,
  ],
})
export class AuthModule {}
