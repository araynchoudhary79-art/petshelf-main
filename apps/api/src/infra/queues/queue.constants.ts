import type { JobsOptions } from "bullmq";
import { z } from "zod";

export const QUEUE_NAMES = {
  NOTIFICATIONS: "notifications",
  ORDER_EXPIRY: "order-expiry",
  MEDIA_OPT: "media-opt",
  SETTLEMENTS: "settlements",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const ALL_QUEUE_NAMES: readonly QueueName[] = [
  QUEUE_NAMES.NOTIFICATIONS,
  QUEUE_NAMES.ORDER_EXPIRY,
  QUEUE_NAMES.MEDIA_OPT,
  QUEUE_NAMES.SETTLEMENTS,
];

export const BASE_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: false,
};

export const DEFAULT_JOB_OPTIONS: Record<QueueName, JobsOptions> = {
  [QUEUE_NAMES.NOTIFICATIONS]: { ...BASE_JOB_OPTIONS, attempts: 5 },
  [QUEUE_NAMES.ORDER_EXPIRY]: { ...BASE_JOB_OPTIONS },
  [QUEUE_NAMES.MEDIA_OPT]: { ...BASE_JOB_OPTIONS },
  [QUEUE_NAMES.SETTLEMENTS]: { ...BASE_JOB_OPTIONS },
};

export const NotificationJobSchema = z.object({
  channel: z.enum(["EMAIL", "WHATSAPP", "SMS"]),
  recipient: z.string().min(1),
  template: z.string().min(1),
  data: z.record(z.unknown()).default({}),
});
export type NotificationJobPayload = z.infer<typeof NotificationJobSchema>;

export const OrderExpiryJobSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().min(1).default("PAYMENT_TIMEOUT"),
});
export type OrderExpiryJobPayload = z.infer<typeof OrderExpiryJobSchema>;

export const MediaOptJobSchema = z.object({
  productId: z.string().uuid(),
  mediaId: z.string().uuid(),
  sourceKey: z.string().min(1),
});
export type MediaOptJobPayload = z.infer<typeof MediaOptJobSchema>;

export const SettlementJobSchema = z.object({
  sellerId: z.string().uuid(),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
});
export type SettlementJobPayload = z.infer<typeof SettlementJobSchema>;

export interface EnqueueResult {
  queued: boolean;
  jobId?: string;
  queue: QueueName;
  error?: string;
}
