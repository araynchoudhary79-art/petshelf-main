import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Queue, type JobsOptions } from "bullmq";
import { EnvConfigService } from "../../config/env-config.service.js";
import {
  DEFAULT_JOB_OPTIONS,
  MediaOptJobSchema,
  NotificationJobSchema,
  OrderExpiryJobSchema,
  QUEUE_NAMES,
  SettlementJobSchema,
  type EnqueueResult,
  type MediaOptJobPayload,
  type NotificationJobPayload,
  type OrderExpiryJobPayload,
  type QueueName,
  type SettlementJobPayload,
} from "./queue.constants.js";

export interface QueueLike {
  add: (name: string, data: unknown, opts?: JobsOptions) => Promise<{ id?: string }>;
  close: () => Promise<void>;
}

export type QueueFactory = (name: QueueName, defaultJobOptions: JobsOptions) => QueueLike;

function parseRedisConnectionUrl(redisUrl: string): {
  host: string;
  port: number;
  password?: string;
  db?: number;
  maxRetriesPerRequest: null;
} {
  const url = new URL(redisUrl);
  const dbPath = url.pathname.replace("/", "");
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 6379,
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(dbPath ? { db: Number(dbPath) } : {}),
    maxRetriesPerRequest: null,
  };
}

@Injectable()
export class QueueProducerService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueProducerService.name);
  private readonly queues = new Map<QueueName, QueueLike>();
  private readonly factory: QueueFactory;

  constructor(private readonly envConfig: EnvConfigService) {
    this.factory = (name, defaultJobOptions) =>
      new Queue(name, {
        connection: parseRedisConnectionUrl(this.envConfig.redisUrl),
        defaultJobOptions,
      });
  }

  static withFactory(envConfig: EnvConfigService, factory: QueueFactory): QueueProducerService {
    const instance = new QueueProducerService(envConfig);
    (instance as unknown as { factory: QueueFactory }).factory = factory;
    return instance;
  }

  getQueueOptions(name: QueueName): JobsOptions {
    return DEFAULT_JOB_OPTIONS[name];
  }

  async enqueueNotification(
    payload: NotificationJobPayload,
    opts?: JobsOptions,
  ): Promise<EnqueueResult> {
    const validated = NotificationJobSchema.parse(payload);
    return this.safeAdd(
      QUEUE_NAMES.NOTIFICATIONS,
      `notify:${validated.channel.toLowerCase()}`,
      validated,
      opts,
    );
  }

  async enqueueOrderExpiry(
    payload: OrderExpiryJobPayload,
    delayMs?: number,
  ): Promise<EnqueueResult> {
    const validated = OrderExpiryJobSchema.parse(payload);
    return this.safeAdd(
      QUEUE_NAMES.ORDER_EXPIRY,
      "expire-order",
      validated,
      delayMs !== undefined ? { delay: delayMs } : undefined,
    );
  }

  async enqueueMediaOpt(payload: MediaOptJobPayload, opts?: JobsOptions): Promise<EnqueueResult> {
    const validated = MediaOptJobSchema.parse(payload);
    return this.safeAdd(QUEUE_NAMES.MEDIA_OPT, "optimize-image", validated, opts);
  }

  async enqueueSettlement(
    payload: SettlementJobPayload,
    opts?: JobsOptions,
  ): Promise<EnqueueResult> {
    const validated = SettlementJobSchema.parse(payload);
    return this.safeAdd(QUEUE_NAMES.SETTLEMENTS, "aggregate-settlement", validated, opts);
  }

  async onModuleDestroy(): Promise<void> {
    const closing = [...this.queues.values()].map(async (queue) => {
      try {
        await queue.close();
      } catch (err) {
        this.logger.warn(
          `Failed closing queue: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
    await Promise.all(closing);
    this.queues.clear();
  }

  private getOrCreateQueue(name: QueueName): QueueLike {
    const existing = this.queues.get(name);
    if (existing) return existing;
    const queue = this.factory(name, DEFAULT_JOB_OPTIONS[name]);
    this.queues.set(name, queue);
    return queue;
  }

  private async safeAdd(
    queueName: QueueName,
    jobName: string,
    payload: unknown,
    opts?: JobsOptions,
  ): Promise<EnqueueResult> {
    try {
      const queue = this.getOrCreateQueue(queueName);
      const mergedOpts: JobsOptions = { ...DEFAULT_JOB_OPTIONS[queueName], ...opts };
      const job = await queue.add(jobName, payload, mergedOpts);
      return { queued: true, queue: queueName, ...(job.id ? { jobId: job.id } : {}) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error({ queue: queueName, jobName }, `Failed to enqueue job: ${message}`);
      return { queued: false, queue: queueName, error: message };
    }
  }
}
