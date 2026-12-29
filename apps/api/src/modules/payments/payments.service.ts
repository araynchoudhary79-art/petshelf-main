import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { EnvConfigService } from "../../config/env-config.service.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { LedgerService } from "../ledger/ledger.service.js";
import { RAZORPAY_GATEWAY, type RazorpayGateway } from "./razorpay.gateway.js";

export const PENDING_PROVIDER_ORDER_PREFIX = "pending:";
export const RECONCILE_AFTER_MS = 15 * 60 * 1000; // 15 minutes
export const EXPIRE_AFTER_MS = 30 * 60 * 1000; // 30 minutes

export interface RazorpayCheckoutDetails {
  razorpayOrderId: string;
  amountPaise: string;
  currency: string;
  keyId: string;
}

export interface WebhookResult {
  received: true;
  duplicate: boolean;
  eventType: string;
  externalEventId: string;
}

export interface ReconciliationSummary {
  reconciledCapturedCount: number;
  expiredCount: number;
  reconciliationErrorCount: number;
}

export interface SubOrderRefundInput {
  subOrderId: string;
  actorId: string;
  actorRole: "ADMIN" | "SELLER" | "CUSTOMER" | "SYSTEM";
  reason: string;
  amountPaise?: bigint;
  restoreStock?: boolean;
  targetSubOrderStatus?: "REFUNDED" | "CANCELLED";
  auditAction?: string;
  ipAddress?: string | null;
}

export interface SubOrderRefundOutcome {
  subOrderId: string;
  subOrderNumber: string;
  orderId: string;
  refundAmountPaise: bigint;
  gatewayRefundId: string;
  subOrderStatus: "REFUNDED" | "CANCELLED";
  paymentStatus: "REFUNDED" | "PARTIALLY_REFUNDED";
  stockRestored: boolean;
  buyerEmail: string | null;
  buyerPhone: string | null;
}

interface ConfirmCapturedInput {
  orderId: string;
  paymentId: string;
  providerPaymentId: string;
  providerSignature: string | null;
  capturedAt: Date;
}

interface CancelAndRestoreInput {
  orderId: string;
  paymentId: string | null;
  targetOrderStatus: "CANCELLED" | "EXPIRED";
  reason: string;
  auditAction: "PAYMENT_FAILED" | "ORDER_PAYMENT_EXPIRED";
  skipIfLocked?: boolean;
}

interface RazorpayWebhookBody {
  event?: unknown;
  payload?: {
    payment?: { entity?: Record<string, unknown> };
    refund?: { entity?: Record<string, unknown> };
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

function extractString(obj: Record<string, unknown> | undefined, key: string): string | undefined {
  const val = obj?.[key];
  return typeof val === "string" && val.length > 0 ? val : undefined;
}

function extractSafePaise(
  obj: Record<string, unknown> | undefined,
  key: string,
): bigint | undefined {
  const val = obj?.[key];
  if (typeof val === "number" && Number.isSafeInteger(val) && val >= 0) {
    return BigInt(val);
  }
  if (typeof val === "string" && /^\d+$/.test(val)) {
    return BigInt(val);
  }
  return undefined;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly envConfig: EnvConfigService,
    private readonly ledgerService: LedgerService,
    private readonly auditLogService: AuditLogService,
    @Inject(RAZORPAY_GATEWAY) private readonly razorpayGateway: RazorpayGateway,
  ) {}

  get keyId(): string {
    return this.envConfig.razorpayKeyId;
  }

  verifyWebhookSignature(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
  ): boolean {
    if (!rawBody || !Buffer.isBuffer(rawBody) || !signatureHeader) {
      return false;
    }
    const trimmedSig = signatureHeader.trim();
    if (trimmedSig.length === 0) {
      return false;
    }

    const expectedHex = createHmac("sha256", this.envConfig.razorpayWebhookSecret)
      .update(rawBody)
      .digest("hex");

    const sigBuf = Buffer.from(trimmedSig, "utf8");
    const expectedBuf = Buffer.from(expectedHex, "utf8");

    if (sigBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(sigBuf, expectedBuf);
  }

  resolveExternalEventId(
    eventIdHeader: string | undefined,
    eventType: string,
    entityId: string | undefined,
    rawBody: Buffer,
  ): string {
    const trimmedHeader = eventIdHeader?.trim();
    if (trimmedHeader && trimmedHeader.length > 0) {
      return trimmedHeader;
    }
    const hashInput = entityId
      ? `${eventType}:${entityId}`
      : `${eventType}:${rawBody.toString("base64")}`;
    const digest = createHash("sha256").update(hashInput).digest("hex");
    return `rzp:${digest}`;
  }

  async createGatewayOrderForOrder(order: {
    id: string;
    totalPaise: bigint;
    paymentId: string;
  }): Promise<RazorpayCheckoutDetails> {
    const rzpOrder = await this.razorpayGateway.createOrder({
      amountPaise: order.totalPaise,
      currency: "INR",
      receipt: order.id,
    });

    await this.prisma.payment.update({
      where: { id: order.paymentId },
      data: {
        providerOrderId: rzpOrder.id,
      },
    });

    return {
      razorpayOrderId: rzpOrder.id,
      amountPaise: order.totalPaise.toString(),
      currency: rzpOrder.currency,
      keyId: this.envConfig.razorpayKeyId,
    };
  }

  async confirmPaymentCapturedTx(
    tx: Prisma.TransactionClient,
    input: ConfirmCapturedInput,
  ): Promise<{ transitioned: boolean }> {
    const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT id, status::text AS status
      FROM orders
      WHERE id = ${input.orderId}::uuid
      FOR UPDATE
    `;
    const orderRow = locked[0];
    if (!orderRow || orderRow.status !== "PENDING_PAYMENT") {
      return { transitioned: false };
    }

    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: {
        subOrders: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!order || order.status !== "PENDING_PAYMENT") {
      return { transitioned: false };
    }

    await tx.payment.update({
      where: { id: input.paymentId },
      data: {
        status: "CAPTURED",
        providerPaymentId: input.providerPaymentId,
        ...(input.providerSignature !== null ? { providerSignature: input.providerSignature } : {}),
        capturedAt: input.capturedAt,
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: { status: "CONFIRMED" },
    });

    await tx.subOrder.updateMany({
      where: { orderId: order.id, status: "PENDING_PAYMENT" },
      data: { status: "CONFIRMED" },
    });

    await this.ledgerService.recordPaymentCaptured(tx, {
      orderId: order.id,
      paymentAmountPaise: order.totalPaise,
      subOrders: order.subOrders.map((so) => ({
        subOrderId: so.id,
        sellerId: so.sellerId,
        subtotalPaise: so.subtotalPaise,
        deliveryFeePaise: so.deliveryFeePaise,
        commissionBps: so.commissionBps,
      })),
    });

    await this.auditLogService.record(
      {
        actorRole: "SYSTEM",
        action: "PAYMENT_CAPTURED",
        entityType: "Order",
        entityId: order.id,
        metadata: {
          paymentId: input.paymentId,
          providerPaymentId: input.providerPaymentId,
          amountPaise: order.totalPaise.toString(),
        },
      },
      tx,
    );

    return { transitioned: true };
  }

  async failPaymentAndRestoreStockTx(
    tx: Prisma.TransactionClient,
    input: CancelAndRestoreInput,
  ): Promise<{ transitioned: boolean }> {
    const locked = input.skipIfLocked
      ? await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status::text AS status
          FROM orders
          WHERE id = ${input.orderId}::uuid AND status = 'PENDING_PAYMENT'
          FOR UPDATE SKIP LOCKED
        `
      : await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status::text AS status
          FROM orders
          WHERE id = ${input.orderId}::uuid
          FOR UPDATE
        `;

    const orderRow = locked[0];
    if (!orderRow || orderRow.status !== "PENDING_PAYMENT") {
      return { transitioned: false };
    }

    const subOrders = await tx.subOrder.findMany({
      where: { orderId: input.orderId },
      include: { items: true },
    });

    // Aggregate quantities per variant and lock deterministically by sorted variantId
    const restoreMap = new Map<string, number>();
    for (const so of subOrders) {
      for (const item of so.items) {
        restoreMap.set(item.variantId, (restoreMap.get(item.variantId) ?? 0) + item.quantity);
      }
    }

    const sortedVariantIds = [...restoreMap.keys()].sort();
    if (sortedVariantIds.length > 0) {
      await tx.$queryRaw<Array<{ id: string; stock_quantity: number }>>`
        SELECT id, stock_quantity
        FROM product_variants
        WHERE id = ANY(${sortedVariantIds}::uuid[])
        ORDER BY id ASC
        FOR UPDATE
      `;

      for (const variantId of sortedVariantIds) {
        const qty = restoreMap.get(variantId) ?? 0;
        if (qty > 0) {
          await tx.productVariant.update({
            where: { id: variantId },
            data: { stockQuantity: { increment: qty } },
          });
        }
      }
    }

    if (input.paymentId) {
      await tx.payment.update({
        where: { id: input.paymentId },
        data: {
          status: "FAILED",
          failureReason: input.reason,
        },
      });
    } else {
      await tx.payment.updateMany({
        where: { orderId: input.orderId, status: "PENDING" },
        data: {
          status: "FAILED",
          failureReason: input.reason,
        },
      });
    }

    await tx.order.update({
      where: { id: input.orderId },
      data: { status: input.targetOrderStatus },
    });

    await tx.subOrder.updateMany({
      where: { orderId: input.orderId, status: "PENDING_PAYMENT" },
      data: {
        status: "CANCELLED",
        cancelledReason: input.reason,
      },
    });

    await this.auditLogService.record(
      {
        actorRole: "SYSTEM",
        action: input.auditAction,
        entityType: "Order",
        entityId: input.orderId,
        metadata: {
          targetOrderStatus: input.targetOrderStatus,
          reason: input.reason,
          restoredVariants: sortedVariantIds.length,
        },
      },
      tx,
    );

    return { transitioned: true };
  }

  async handleWebhook(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
    eventIdHeader: string | undefined,
    parsedBody: unknown,
  ): Promise<WebhookResult> {
    if (!this.verifyWebhookSignature(rawBody, signatureHeader)) {
      throw new UnauthorizedException({
        code: "INVALID_WEBHOOK_SIGNATURE",
        message: "Invalid Razorpay webhook signature",
      });
    }

    const body = (
      typeof parsedBody === "object" && parsedBody !== null ? parsedBody : {}
    ) as RazorpayWebhookBody;

    const eventType = typeof body.event === "string" ? body.event : "unknown";
    const paymentEntity = body.payload?.payment?.entity;
    const refundEntity = body.payload?.refund?.entity;
    const entityId =
      extractString(paymentEntity, "id") ?? extractString(refundEntity, "id") ?? undefined;

    const externalEventId = this.resolveExternalEventId(
      eventIdHeader,
      eventType,
      entityId,
      rawBody ?? Buffer.alloc(0),
    );

    try {
      await this.prisma.$transaction(async (tx) => {
        const eventRow = await tx.webhookEvent.create({
          data: {
            provider: "RAZORPAY",
            externalEventId,
            eventType,
            payload: (parsedBody ?? {}) as Prisma.InputJsonValue,
          },
        });

        const now = new Date();

        let processingError: string | null = null;
        if (eventType === "payment.captured") {
          const razorpayOrderId = extractString(paymentEntity, "order_id");
          const razorpayPaymentId = extractString(paymentEntity, "id");
          const capturedAmountPaise = extractSafePaise(paymentEntity, "amount");
          if (razorpayOrderId && razorpayPaymentId) {
            const payment = await tx.payment.findUnique({
              where: { providerOrderId: razorpayOrderId },
            });
            if (payment) {
              if (
                capturedAmountPaise !== undefined &&
                capturedAmountPaise !== payment.amountPaise
              ) {
                processingError = `Captured amount ${capturedAmountPaise.toString()} does not match expected ${payment.amountPaise.toString()}`;
                this.logger.warn(`Order ${payment.orderId}: ${processingError}`);
              } else {
                await this.confirmPaymentCapturedTx(tx, {
                  orderId: payment.orderId,
                  paymentId: payment.id,
                  providerPaymentId: razorpayPaymentId,
                  providerSignature: signatureHeader ?? null,
                  capturedAt: now,
                });
              }
            }
          }
        } else if (eventType === "payment.failed") {
          const razorpayOrderId = extractString(paymentEntity, "order_id");
          const failureReason =
            extractString(paymentEntity, "error_description") ?? "Payment failed on Razorpay";
          if (razorpayOrderId) {
            const payment = await tx.payment.findUnique({
              where: { providerOrderId: razorpayOrderId },
            });
            if (payment) {
              await this.failPaymentAndRestoreStockTx(tx, {
                orderId: payment.orderId,
                paymentId: payment.id,
                targetOrderStatus: "CANCELLED",
                reason: failureReason,
                auditAction: "PAYMENT_FAILED",
              });
            }
          }
        } else if (eventType === "refund.processed") {
          const razorpayPaymentId = extractString(refundEntity, "payment_id");
          const refundAmountPaise = extractSafePaise(refundEntity, "amount");
          if (razorpayPaymentId && refundAmountPaise !== undefined && refundAmountPaise > 0n) {
            const payment = await tx.payment.findUnique({
              where: { providerPaymentId: razorpayPaymentId },
              include: {
                order: {
                  include: { subOrders: { orderBy: { createdAt: "asc" } } },
                },
              },
            });
            if (payment) {
              const isFullRefund = refundAmountPaise >= payment.amountPaise;
              await tx.payment.update({
                where: { id: payment.id },
                data: {
                  status: isFullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED",
                },
              });

              if (isFullRefund) {
                await tx.subOrder.updateMany({
                  where: { orderId: payment.orderId },
                  data: { status: "REFUNDED" },
                });
              }

              await this.ledgerService.recordRefundProcessed(tx, {
                orderId: payment.orderId,
                refundAmountPaise,
                subOrders: isFullRefund
                  ? payment.order.subOrders.map((so) => ({
                      subOrderId: so.id,
                      sellerId: so.sellerId,
                      subtotalPaise: so.subtotalPaise,
                      deliveryFeePaise: so.deliveryFeePaise,
                      commissionBps: so.commissionBps,
                    }))
                  : [],
                description: `Razorpay refund ${extractString(refundEntity, "id") ?? ""}`.trim(),
              });

              await this.auditLogService.record(
                {
                  actorRole: "SYSTEM",
                  action: "PAYMENT_REFUND_PROCESSED",
                  entityType: "Order",
                  entityId: payment.orderId,
                  metadata: {
                    paymentId: payment.id,
                    providerPaymentId: razorpayPaymentId,
                    refundAmountPaise: refundAmountPaise.toString(),
                    fullRefund: isFullRefund,
                  },
                },
                tx,
              );
            }
          }
        }

        await tx.webhookEvent.update({
          where: { id: eventRow.id },
          data: {
            processedAt: now,
            ...(processingError !== null ? { processingError } : {}),
          },
        });
      });

      return {
        received: true,
        duplicate: false,
        eventType,
        externalEventId,
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return {
          received: true,
          duplicate: true,
          eventType,
          externalEventId,
        };
      }
      throw err;
    }
  }

  /**
   * 1. Reconciles PENDING_PAYMENT orders older than 15 minutes against Razorpay;
   *    if captured, confirms the order and writes balanced ledger entries.
   * 2. Expires remaining PENDING_PAYMENT orders older than 30 minutes (skipping any
   *    whose Razorpay lookup errored out so a paid order is never prematurely expired),
   *    locking order rows with `FOR UPDATE SKIP LOCKED` and restoring stock in sorted
   *    variant ID order.
   */
  async reconcileAndExpirePendingOrders(now: Date = new Date()): Promise<ReconciliationSummary> {
    const reconcileCutoff = new Date(now.getTime() - RECONCILE_AFTER_MS);
    const expireCutoff = new Date(now.getTime() - EXPIRE_AFTER_MS);

    let reconciledCapturedCount = 0;
    let expiredCount = 0;
    let reconciliationErrorCount = 0;
    const reconciliationFailedOrderIds = new Set<string>();

    // Step 1: Reconcile orders older than 15m against Razorpay
    const toReconcile = await this.prisma.order.findMany({
      where: {
        status: "PENDING_PAYMENT",
        createdAt: { lt: reconcileCutoff },
      },
      include: {
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    for (const order of toReconcile) {
      const payment = order.payments[0];
      if (!payment || payment.providerOrderId.startsWith(PENDING_PROVIDER_ORDER_PREFIX)) {
        continue;
      }

      try {
        const gatewayPayments = await this.razorpayGateway.fetchOrderPayments(
          payment.providerOrderId,
        );
        const capturedPayment = gatewayPayments.find((gp) => gp.status === "captured");
        if (capturedPayment) {
          const outcome = await this.prisma.$transaction((tx) =>
            this.confirmPaymentCapturedTx(tx, {
              orderId: order.id,
              paymentId: payment.id,
              providerPaymentId: capturedPayment.id,
              providerSignature: null,
              capturedAt: now,
            }),
          );
          if (outcome.transitioned) {
            reconciledCapturedCount++;
          }
        }
      } catch (err) {
        reconciliationErrorCount++;
        reconciliationFailedOrderIds.add(order.id);
        this.logger.warn(
          `Failed to reconcile Razorpay order ${payment.providerOrderId} for order ${order.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    // Step 2: Expire orders still PENDING_PAYMENT older than 30m
    const toExpire = await this.prisma.order.findMany({
      where: {
        status: "PENDING_PAYMENT",
        createdAt: { lt: expireCutoff },
      },
      include: {
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    for (const order of toExpire) {
      if (reconciliationFailedOrderIds.has(order.id)) {
        continue;
      }

      const payment = order.payments[0];
      const outcome = await this.prisma.$transaction((tx) =>
        this.failPaymentAndRestoreStockTx(tx, {
          orderId: order.id,
          paymentId: payment?.id ?? null,
          targetOrderStatus: "EXPIRED",
          reason: "Payment window expired after 30 minutes",
          auditAction: "ORDER_PAYMENT_EXPIRED",
          skipIfLocked: true,
        }),
      );
      if (outcome.transitioned) {
        expiredCount++;
      }
    }

    return {
      reconciledCapturedCount,
      expiredCount,
      reconciliationErrorCount,
    };
  }

  /**
   * Executes a lock-safe, settlement-checked sub-order refund with zero DB locks
   * held across the external Razorpay HTTP refund call:
   *  - Phase 1 (short tx): lock `sub_orders` `FOR UPDATE`, verify not refunded/cancelled,
   *    verify no `settlement_items` row exists, verify captured/partially-refunded prepaid payment,
   *    and validate `0 < refundAmountPaise <= subtotal + deliveryFee`.
   *  - Phase 2 (no lock): call `RazorpayGateway.createRefund(...)`.
   *  - Phase 3 (short tx): re-lock `sub_orders` `FOR UPDATE`, re-check idempotency & settlement,
   *    update `sub_orders` and `payments` (`REFUNDED` vs `PARTIALLY_REFUNDED`), record balanced
   *    ledger reversal (full sub-order split on full refund; escrow/refund-outflow pair on partial),
   *    optionally restore stock with sorted `FOR UPDATE` variant locks, and write audit log.
   */
  async refundSubOrder(input: SubOrderRefundInput): Promise<SubOrderRefundOutcome> {
    const targetStatus = input.targetSubOrderStatus ?? "REFUNDED";
    const auditAction = input.auditAction ?? "SUB_ORDER_REFUNDED";

    // Phase 1: Validate under short row lock (released before Razorpay HTTP call)
    const plan = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text AS status
        FROM sub_orders
        WHERE id = ${input.subOrderId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException({
          code: "SUB_ORDER_NOT_FOUND",
          message: "Sub-order not found",
        });
      }

      const subOrder = await tx.subOrder.findUnique({
        where: { id: input.subOrderId },
        include: {
          order: {
            include: {
              payments: { orderBy: { createdAt: "desc" } },
            },
          },
        },
      });
      if (!subOrder) {
        throw new NotFoundException({
          code: "SUB_ORDER_NOT_FOUND",
          message: "Sub-order not found",
        });
      }
      if (subOrder.status === "REFUNDED") {
        throw new ConflictException({
          code: "SUB_ORDER_ALREADY_REFUNDED",
          message: "Sub-order has already been refunded",
        });
      }

      const settled = await tx.settlementItem.findUnique({
        where: { subOrderId: subOrder.id },
        select: { id: true, settlementId: true },
      });
      if (settled) {
        throw new ConflictException({
          code: "SUB_ORDER_ALREADY_SETTLED",
          message: "Sub-order has already been included in a seller settlement",
        });
      }

      const refundablePayment = subOrder.order.payments.find(
        (p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED",
      );
      if (!refundablePayment || !refundablePayment.providerPaymentId) {
        throw new BadRequestException({
          code: "PAYMENT_NOT_REFUNDABLE",
          message: "Sub-order does not have a captured prepaid Razorpay payment",
        });
      }

      const maxRefundablePaise = subOrder.subtotalPaise + subOrder.deliveryFeePaise;
      const refundAmountPaise = input.amountPaise ?? maxRefundablePaise;
      if (refundAmountPaise <= 0n || refundAmountPaise > maxRefundablePaise) {
        throw new BadRequestException({
          code: "INVALID_REFUND_AMOUNT",
          message: `refundAmountPaise must be between 1 and ${maxRefundablePaise.toString()}`,
        });
      }

      return {
        providerPaymentId: refundablePayment.providerPaymentId,
        refundAmountPaise,
        isFullSubOrderRefund: refundAmountPaise === maxRefundablePaise,
      };
    });

    // Phase 2: External Razorpay HTTP refund (no DB lock held)
    const gatewayRefund = await this.razorpayGateway.createRefund(
      plan.providerPaymentId,
      plan.refundAmountPaise,
      {
        subOrderId: input.subOrderId,
        reason: input.reason.slice(0, 200),
      },
    );

    // Phase 3: Re-lock and persist state + balanced ledger + optional stock restore
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sub_orders WHERE id = ${input.subOrderId}::uuid FOR UPDATE
      `;

      const subOrder = await tx.subOrder.findUnique({
        where: { id: input.subOrderId },
        include: {
          order: {
            include: {
              user: { select: { email: true, phone: true } },
              payments: { orderBy: { createdAt: "desc" } },
              subOrders: { select: { id: true, status: true } },
            },
          },
          items: true,
        },
      });
      if (!subOrder) {
        throw new NotFoundException({
          code: "SUB_ORDER_NOT_FOUND",
          message: "Sub-order not found",
        });
      }
      if (subOrder.status === "REFUNDED") {
        throw new ConflictException({
          code: "SUB_ORDER_ALREADY_REFUNDED",
          message: "Sub-order has already been refunded",
        });
      }
      const settled = await tx.settlementItem.findUnique({
        where: { subOrderId: subOrder.id },
        select: { id: true },
      });
      if (settled) {
        throw new ConflictException({
          code: "SUB_ORDER_ALREADY_SETTLED",
          message: "Sub-order has already been included in a seller settlement",
        });
      }

      const payment = subOrder.order.payments.find(
        (p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED",
      );
      if (!payment) {
        throw new BadRequestException({
          code: "PAYMENT_NOT_REFUNDABLE",
          message: "Sub-order does not have a captured prepaid Razorpay payment",
        });
      }

      const previousStatus = subOrder.status;
      await tx.subOrder.update({
        where: { id: subOrder.id },
        data: {
          status: targetStatus,
          ...(targetStatus === "CANCELLED" ? { cancelledReason: input.reason } : {}),
        },
      });

      const allSubOrdersRefundedOrCancelled = subOrder.order.subOrders.every(
        (so) => so.id === subOrder.id || so.status === "REFUNDED" || so.status === "CANCELLED",
      );
      const paymentStatus: "REFUNDED" | "PARTIALLY_REFUNDED" =
        plan.isFullSubOrderRefund && allSubOrdersRefundedOrCancelled
          ? "REFUNDED"
          : "PARTIALLY_REFUNDED";

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: paymentStatus },
      });

      if (targetStatus === "CANCELLED" && allSubOrdersRefundedOrCancelled) {
        await tx.order.update({
          where: { id: subOrder.orderId },
          data: { status: "CANCELLED" },
        });
      }

      await this.ledgerService.recordRefundProcessed(tx, {
        orderId: subOrder.orderId,
        refundAmountPaise: plan.refundAmountPaise,
        // Full sub-order refund reverses exact commission/payable split; partial refund records
        // balanced ESCROW_HOLDING debit / REFUND_OUTFLOW credit without over-reversing commission.
        subOrders: plan.isFullSubOrderRefund
          ? [
              {
                subOrderId: subOrder.id,
                sellerId: subOrder.sellerId,
                subtotalPaise: subOrder.subtotalPaise,
                deliveryFeePaise: subOrder.deliveryFeePaise,
                commissionBps: subOrder.commissionBps,
              },
            ]
          : [],
        description: `${auditAction} for sub-order ${subOrder.subOrderNumber}: ${input.reason}`,
      });

      const shouldRestoreStock = Boolean(input.restoreStock) && previousStatus !== "CANCELLED";
      if (shouldRestoreStock) {
        const restoreMap = new Map<string, number>();
        for (const item of subOrder.items) {
          restoreMap.set(item.variantId, (restoreMap.get(item.variantId) ?? 0) + item.quantity);
        }
        const sortedVariantIds = [...restoreMap.keys()].sort();
        if (sortedVariantIds.length > 0) {
          await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM product_variants
            WHERE id = ANY(${sortedVariantIds}::uuid[])
            ORDER BY id ASC
            FOR UPDATE
          `;
          for (const variantId of sortedVariantIds) {
            const qty = restoreMap.get(variantId) ?? 0;
            if (qty > 0) {
              await tx.productVariant.update({
                where: { id: variantId },
                data: { stockQuantity: { increment: qty } },
              });
            }
          }
        }
      }

      await this.auditLogService.record(
        {
          actorId: input.actorRole === "SYSTEM" ? undefined : input.actorId,
          actorRole: input.actorRole,
          action: auditAction,
          entityType: "SUB_ORDER",
          entityId: subOrder.id,
          metadata: {
            refundAmountPaise: plan.refundAmountPaise.toString(),
            fullSubOrderRefund: plan.isFullSubOrderRefund,
            paymentStatus,
            reason: input.reason,
            gatewayRefundId: gatewayRefund.id,
            restoreStock: shouldRestoreStock,
          },
          ipAddress: input.ipAddress ?? null,
        },
        tx,
      );

      return {
        subOrderId: subOrder.id,
        subOrderNumber: subOrder.subOrderNumber,
        orderId: subOrder.orderId,
        refundAmountPaise: plan.refundAmountPaise,
        gatewayRefundId: gatewayRefund.id,
        subOrderStatus: targetStatus,
        paymentStatus,
        stockRestored: shouldRestoreStock,
        buyerEmail: subOrder.order.user?.email ?? null,
        buyerPhone: subOrder.order.user?.phone ?? null,
      };
    });
  }
}
