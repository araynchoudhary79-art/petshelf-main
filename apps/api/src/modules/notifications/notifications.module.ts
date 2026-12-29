import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsWorker } from "./notifications.worker.js";
import { ResendEmailService } from "./resend-email.service.js";
import { WhatsAppSmsService } from "./whatsapp-sms.service.js";

@Module({
  imports: [InfraModule, AuthModule],
  controllers: [NotificationsController],
  providers: [ResendEmailService, WhatsAppSmsService, NotificationsWorker],
  exports: [ResendEmailService, WhatsAppSmsService],
})
export class NotificationsModule {}
