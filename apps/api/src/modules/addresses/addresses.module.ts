import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AddressesController } from "./addresses.controller.js";
import { AddressesService } from "./addresses.service.js";

@Module({
  imports: [InfraModule, AuthModule],
  controllers: [AddressesController],
  providers: [AddressesService],
  exports: [AddressesService],
})
export class AddressesModule {}
