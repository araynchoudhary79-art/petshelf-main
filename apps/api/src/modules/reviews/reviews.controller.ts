import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

@ApiTags("reviews")
@Controller("reviews")
export class ReviewsController {
  @Get()
  @ApiOperation({ summary: "List reviews (stub)" })
  listReviews(): { module: string; items: never[] } {
    return { module: "reviews", items: [] };
  }
}
