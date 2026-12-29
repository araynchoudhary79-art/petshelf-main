import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Worker, type Job } from "bullmq";
import { EnvConfigService } from "../../config/env-config.service.js";
import { NotificationJobSchema, QUEUE_NAMES } from "../../infra/queues/queue.constants.js";
import { ResendEmailService } from "./resend-email.service.js";
import { WhatsAppSmsService } from "./whatsapp-sms.service.js";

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
export class NotificationsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsWorker.name);
  private worker: Worker | null = null;

  constructor(
    private readonly envConfig: EnvConfigService,
    private readonly emailService: ResendEmailService,
    private readonly whatsAppSmsService: WhatsAppSmsService,
  ) {}

  onModuleInit(): void {
    if (process.env.ENABLE_QUEUE_WORKERS !== "true") {
      return;
    }

    this.worker = new Worker(
      QUEUE_NAMES.NOTIFICATIONS,
      async (job: Job) => this.processJob(job.data),
      {
        connection: parseRedisConnectionUrl(this.envConfig.redisUrl),
        concurrency: 5,
      },
    );

    this.worker.on("failed", (job, err) => {
      this.logger.error(
        { jobId: job?.id, queue: QUEUE_NAMES.NOTIFICATIONS },
        `Notification job failed: ${err.message}`,
      );
    });
  }

  async processJob(rawData: unknown): Promise<{ handled: boolean; dryRun?: boolean }> {
    const payload = NotificationJobSchema.parse(rawData);
    if (payload.channel !== "EMAIL") {
      const result = await this.whatsAppSmsService.sendMessage({
        channel: payload.channel,
        to: payload.recipient,
        template: payload.template,
        data: payload.data,
      });
      return { handled: true, dryRun: result.dryRun };
    }

    const result = await this.emailService.sendTemplatedEmail({
      to: payload.recipient,
      template: payload.template,
      data: payload.data,
    });
    return { handled: true, dryRun: result.dryRun };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
