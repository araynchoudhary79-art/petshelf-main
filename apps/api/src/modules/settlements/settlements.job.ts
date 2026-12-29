import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { EnvConfigService } from "../../config/env-config.service.js";
import { parseBullMqConnection } from "../payments/jobs/payment-reconciliation.job.js";
import { SettlementsService, type SettlementCalculationSummary } from "./settlements.service.js";

export const WEEKLY_SETTLEMENT_QUEUE = "weekly-settlement-calculation";
export const WEEKLY_SETTLEMENT_SCHEDULER_ID = "weekly-settlement-every-monday-0200-ist";
// Mondays 02:00 IST (UTC+05:30) = Sundays 20:30 UTC
export const WEEKLY_SETTLEMENT_CRON = "30 20 * * 0";

@Injectable()
export class SettlementsJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SettlementsJob.name);
  private queue: Queue | undefined;
  private worker: Worker<unknown, SettlementCalculationSummary> | undefined;

  constructor(
    private readonly envConfig: EnvConfigService,
    private readonly settlementsService: SettlementsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.envConfig.nodeEnv === "test") {
      return;
    }

    const connection = parseBullMqConnection(this.envConfig.redisUrl);

    this.queue = new Queue(WEEKLY_SETTLEMENT_QUEUE, { connection });
    this.worker = new Worker<unknown, SettlementCalculationSummary>(
      WEEKLY_SETTLEMENT_QUEUE,
      async () => this.runOnce(),
      { connection },
    );

    this.worker.on("error", (err: Error) => {
      this.logger.warn(`BullMQ weekly settlement worker error: ${err.message}`);
    });
    this.queue.on("error", (err: Error) => {
      this.logger.warn(`BullMQ weekly settlement queue error: ${err.message}`);
    });

    await this.queue.upsertJobScheduler(WEEKLY_SETTLEMENT_SCHEDULER_ID, {
      pattern: WEEKLY_SETTLEMENT_CRON,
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

  async runOnce(now?: Date): Promise<SettlementCalculationSummary> {
    return this.settlementsService.calculateWeeklySettlements(now);
  }
}
