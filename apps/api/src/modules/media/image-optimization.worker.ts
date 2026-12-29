import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Queue, Worker, type ConnectionOptions, type Job } from "bullmq";
import { ImageOptimizationProcessor } from "./image-optimization.processor.js";
import {
  IMAGE_OPTIMIZATION_BACKOFF_MS,
  IMAGE_OPTIMIZATION_MAX_ATTEMPTS,
  IMAGE_OPTIMIZATION_QUEUE,
  imageOptimizationJobSchema,
  type ImageOptimizationJobData,
  type ImageOptimizationResult,
} from "./image-optimization.types.js";

function parseRedisConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || "6379"),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

function shouldAutoStartBullMq(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.ENABLE_QUEUE_WORKERS === "true" && env.NODE_ENV !== "test" && Boolean(env.REDIS_URL?.trim())
  );
}

@Injectable()
export class ImageOptimizationQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImageOptimizationQueueService.name);
  private queue: Queue<ImageOptimizationJobData, ImageOptimizationResult> | undefined;

  onModuleInit(): void {
    if (!shouldAutoStartBullMq(process.env)) {
      this.logger.log(
        "Skipping BullMQ image optimization queue init (ENABLE_QUEUE_WORKERS != true, NODE_ENV=test, or REDIS_URL unset).",
      );
      return;
    }

    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      return;
    }

    this.queue = new Queue<ImageOptimizationJobData, ImageOptimizationResult>(
      IMAGE_OPTIMIZATION_QUEUE,
      {
        connection: parseRedisConnection(redisUrl),
        defaultJobOptions: {
          attempts: IMAGE_OPTIMIZATION_MAX_ATTEMPTS,
          backoff: {
            type: "exponential",
            delay: IMAGE_OPTIMIZATION_BACKOFF_MS,
          },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      },
    );
  }

  async enqueue(rawData: unknown): Promise<{ jobId: string | undefined }> {
    const parsed = imageOptimizationJobSchema.safeParse(rawData);
    if (!parsed.success) {
      throw new Error(
        `Invalid image optimization enqueue payload: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }

    if (!this.queue) {
      if (process.env.NODE_ENV === "test") {
        return { jobId: `test-job-${randomUUID()}` };
      }
      throw new ServiceUnavailableException(
        "Image optimization queue is not initialized (ENABLE_QUEUE_WORKERS != true or REDIS_URL missing).",
      );
    }

    const job = await this.queue.add("optimize-webp", parsed.data);
    return { jobId: job.id };
  }

  setQueueForTesting(
    queue: Queue<ImageOptimizationJobData, ImageOptimizationResult> | undefined,
  ): void {
    this.queue = queue;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
      this.queue = undefined;
    }
  }
}

@Injectable()
export class ImageOptimizationWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImageOptimizationWorker.name);
  private worker: Worker<ImageOptimizationJobData, ImageOptimizationResult> | undefined;

  constructor(private readonly processor: ImageOptimizationProcessor) {}

  onModuleInit(): void {
    if (!shouldAutoStartBullMq(process.env)) {
      this.logger.log(
        "Skipping BullMQ image optimization worker init (ENABLE_QUEUE_WORKERS != true, NODE_ENV=test, or REDIS_URL unset).",
      );
      return;
    }

    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      return;
    }

    this.worker = new Worker<ImageOptimizationJobData, ImageOptimizationResult>(
      IMAGE_OPTIMIZATION_QUEUE,
      async (job) => this.handleJob(job),
      {
        connection: parseRedisConnection(redisUrl),
        concurrency: 2,
      },
    );

    this.worker.on("failed", (job, err) => {
      this.logger.error(
        `BullMQ job ${job?.id ?? "unknown"} failed (attempt ${job?.attemptsMade ?? 0}): ${err.message}`,
      );
    });
  }

  async handleJob(
    job: Pick<Job<ImageOptimizationJobData>, "id" | "data" | "attemptsMade" | "opts">,
  ): Promise<ImageOptimizationResult> {
    const attempt = (job.attemptsMade ?? 0) + 1;
    const maxAttempts = job.opts?.attempts ?? IMAGE_OPTIMIZATION_MAX_ATTEMPTS;

    return this.processor.processJob(job.data, {
      attempt,
      maxAttempts,
      jobId: job.id,
    });
  }

  setWorkerForTesting(
    worker: Worker<ImageOptimizationJobData, ImageOptimizationResult> | undefined,
  ): void {
    this.worker = worker;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = undefined;
    }
  }
}
