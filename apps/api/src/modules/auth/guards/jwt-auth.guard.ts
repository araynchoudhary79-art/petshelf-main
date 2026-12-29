import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../../../infra/prisma.service.js";
import type { AuthenticatedRequest } from "../auth.types.js";
import { TokenService } from "../token.service.js";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;

    if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Missing or malformed Authorization Bearer header",
      });
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (token.length === 0) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Missing Bearer access token",
      });
    }

    const payload = this.tokenService.verifyAccessToken(token);

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: "INVALID_ACCESS_TOKEN",
        message: "User associated with access token no longer exists",
      });
    }

    if (!user.isActive) {
      throw new ForbiddenException({
        code: "ACCOUNT_INACTIVE",
        message: "Account is inactive or suspended",
      });
    }

    req.user = {
      userId: user.id,
      role: user.role,
      jti: payload.jti,
    };

    return true;
  }
}
