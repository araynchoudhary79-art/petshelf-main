import type { EnvConfigService } from "../../config/env-config.service.js";
import type { MediaStorageConfig } from "./media.types.js";

export function loadMediaStorageConfig(envConfig: EnvConfigService): MediaStorageConfig {
  return {
    endpoint: envConfig.r2Endpoint,
    region: envConfig.r2Region,
    accessKeyId: envConfig.r2AccessKeyId,
    secretAccessKey: envConfig.r2SecretAccessKey,
    publicBucket: envConfig.r2BucketPublic,
    privateBucket: envConfig.r2BucketPrivate,
    publicBaseUrl: envConfig.r2PublicBaseUrl,
    forcePathStyle: envConfig.r2ForcePathStyle,
  };
}
