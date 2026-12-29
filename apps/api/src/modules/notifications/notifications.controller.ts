import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { ApiStandardErrorResponses } from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";

const NotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
type NotificationsQuery = z.infer<typeof NotificationsQuerySchema>;

@ApiTags("notifications")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("notifications")
export class NotificationsController {
  @Get()
  @ApiOperation({
    summary: "List authenticated user's notifications (empty paginated envelope; no DB table yet)",
  })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  listNotifications(
    @CurrentUser() _user: AuthenticatedUser,
    @ZodQuery(NotificationsQuerySchema) query: NotificationsQuery,
  ): { data: never[]; meta: PaginationMetaDto } {
    return {
      data: [],
      meta: {
        page: query.page,
        limit: query.limit,
        total: 0,
        totalPages: 0,
      },
    };
  }
}
