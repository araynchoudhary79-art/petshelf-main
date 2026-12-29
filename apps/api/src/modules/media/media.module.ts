import { Logger, Module } from "@nestjs/common";
import { EnvConfigService } from "../../config/env-config.service.js";
import { InfraModule } from "../../infra/infra.module.js";
import { AuditLogModule } from "../audit/audit-log.module.js";
import { AuthModule } from "../auth/auth.module.js";
import {
  ImageOptimizationProcessor,
  MEDIA_DEAD_LETTER_HANDLER,
} from "./image-optimization.processor.js";
import {
  ImageOptimizationQueueService,
  ImageOptimizationWorker,
} from "./image-optimization.worker.js";
import { loadMediaStorageConfig } from "./media.config.js";
import { MediaController } from "./media.controller.js";
import { MediaOptimizeService } from "./media-optimize.service.js";
import { MediaPresignService } from "./media-presign.service.js";
import { MEDIA_STORAGE_CONFIG, MediaStorageService } from "./media-storage.service.js";

const deadLetterLogger = new Logger("ImageOptimizationDeadLetter");

@Module({
  imports: [InfraModule, AuditLogModule, AuthModule],
  controllers: [MediaController],
  providers: [
    {
      provide: MEDIA_STORAGE_CONFIG,
      inject: [EnvConfigService],
      useFactory: (envConfig: EnvConfigService) => loadMediaStorageConfig(envConfig),
    },
    {
      provide: MEDIA_DEAD_LETTER_HANDLER,
      useValue: (event: {
        jobId?: string | undefined;
        sourceKey: string;
        attempt: number;
        maxAttempts: number;
        error: Error;
      }) => {
        deadLetterLogger.error(
          `Image optimization dead-lettered (jobId=${event.jobId ?? "unknown"}, key=${event.sourceKey}, attempt=${event.attempt}/${event.maxAttempts}): ${event.error.message}`,
        );
      },
    },
    MediaStorageService,
    MediaPresignService,
    MediaOptimizeService,
    ImageOptimizationProcessor,
    ImageOptimizationQueueService,
    ImageOptimizationWorker,
  ],
  exports: [
    MediaStorageService,
    MediaPresignService,
    MediaOptimizeService,
    ImageOptimizationProcessor,
    ImageOptimizationQueueService,
  ],
})
export class MediaModule {}
