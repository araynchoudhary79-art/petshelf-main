import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { EnvConfigService } from "../../../config/env-config.service.js";
import { PaymentsService, type ReconciliationSummary } from "../payments.service.js";

export const PAYMENT_RECONCILIATION_QUEUE = "payment-reconciliation";
export const PAYMENT_RECONCILIATION_SCHEDULER_ID = "payment-reconciliation-every-10m";
export const PAYMENT_RECONCILIATION_INTERVAL_MS = 10 * 60 * 1000;

export function parseBullMqConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl);
  const dbPath = url.pathname.replace("/", "");
  const db = dbPath.length > 0 && /^\d+$/.test(dbPath) ? Number(dbPath) : undefined;
  const options: ConnectionOptions = {
    host: url.hostname,
    port: url.port.length > 0 ? Number(url.port) : 6379,
    maxRetriesPerRequest: null,
  };
  if (url.username) {
    options.username = decodeURIComponent(url.username);
  }
  if (url.password) {
    options.password = decodeURIComponent(url.password);
  }
  if (db !== undefined) {
    options.db = db;
  }
  if (url.protocol === "rediss:") {
    options.tls = {};
  }
  return options;
}

@Injectable()
export class PaymentReconciliationJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentReconciliationJob.name);
  private queue: Queue | undefined;
  private worker: Worker<unknown, ReconciliationSummary> | undefined;

  constructor(
    private readonly envConfig: EnvConfigService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.envConfig.nodeEnv === "test") {
      return;
    }

    const connection = parseBullMqConnection(this.envConfig.redisUrl);

    this.queue = new Queue(PAYMENT_RECONCILIATION_QUEUE, { connection });
    this.worker = new Worker<unknown, ReconciliationSummary>(
      PAYMENT_RECONCILIATION_QUEUE,
      async () => this.runOnce(),
      { connection },
    );

    this.worker.on("error", (err: Error) => {
      this.logger.warn(`BullMQ reconciliation worker error: ${err.message}`);
    });
    this.queue.on("error", (err: Error) => {
      this.logger.warn(`BullMQ reconciliation queue error: ${err.message}`);
    });

    await this.queue.upsertJobScheduler(PAYMENT_RECONCILIATION_SCHEDULER_ID, {
      every: PAYMENT_RECONCILIATION_INTERVAL_MS,
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = undefined;
    }
    if (this.queue) {
      await this.queue.close();
      this.queue = undefined;
    }
  }

  async runOnce(now?: Date): Promise<ReconciliationSummary> {
    return this.paymentsService.reconcileAndExpirePendingOrders(now);
  }
}
