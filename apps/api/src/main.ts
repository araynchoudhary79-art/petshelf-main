import "reflect-metadata";
import { pathToFileURL } from "node:url";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module.js";
import { EnvConfigService } from "./config/env-config.service.js";
import { initSentry } from "./observability/sentry.js";
import { buildOpenApiDocument } from "./swagger.js";

export async function bootstrap(): Promise<void> {
  await initSentry();
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.useLogger(app.get(Logger));
  const envConfig = app.get(EnvConfigService);

  const expressApp = app.getHttpAdapter().getInstance() as {
    set?: (name: string, value: unknown) => void;
  };
  if (typeof expressApp.set === "function") {
    expressApp.set("trust proxy", envConfig.trustProxy);
  }

  app.enableShutdownHooks();
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1", {
    exclude: ["health"],
  });

  app.use(
    helmet({
      contentSecurityPolicy: true,
      frameguard: { action: "deny" },
      noSniff: true,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: envConfig.isProduction
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
    }),
  );

  const allowedOrigins = new Set(envConfig.corsAllowedOrigins);
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
      "X-Requested-With",
      "X-Request-Id",
    ],
  });

  SwaggerModule.setup("api/docs", app, buildOpenApiDocument(app));
  await app.listen(envConfig.port);
}

const isEntrypoint =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) void bootstrap();
