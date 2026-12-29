import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { CartController } from "./cart.controller.js";
import { CartService } from "./cart.service.js";
import { CouponsService } from "./coupons.service.js";

@Module({
  imports: [InfraModule, AuthModule],
  controllers: [CartController],
  providers: [CartService, CouponsService],
  exports: [CartService, CouponsService],
})
export class CartModule {}
