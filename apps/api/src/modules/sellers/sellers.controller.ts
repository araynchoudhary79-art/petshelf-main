import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

@ApiTags("sellers")
@Controller("sellers")
export class SellersController {
  @Get()
  @ApiOperation({ summary: "List sellers (stub)" })
  listSellers(): { module: string; items: never[] } {
    return { module: "sellers", items: [] };
  }
}
