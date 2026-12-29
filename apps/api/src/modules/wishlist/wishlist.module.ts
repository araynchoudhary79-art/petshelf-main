import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { WishlistController } from "./wishlist.controller.js";
import { WishlistService } from "./wishlist.service.js";

@Module({
  imports: [InfraModule, AuthModule],
  controllers: [WishlistController],
  providers: [WishlistService],
  exports: [WishlistService],
})
export class WishlistModule {}
