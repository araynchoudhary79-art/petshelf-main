import { Global, Module } from "@nestjs/common";
import { EncryptionService } from "../common/crypto/encryption.service.js";
import { EnvConfigService } from "../config/env-config.service.js";
import { PrismaService } from "./prisma.service.js";
import { QueueProducerService } from "./queues/queue-producer.service.js";
import { RedisService } from "./redis.service.js";

@Global()
@Module({
  providers: [
    EnvConfigService,
    EncryptionService,
    PrismaService,
    RedisService,
    QueueProducerService,
  ],
  exports: [EnvConfigService, EncryptionService, PrismaService, RedisService, QueueProducerService],
})
export class InfraModule {}
