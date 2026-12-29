import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { type CheckoutInput, type UserRole } from "@petshelf/shared-types";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { CouponsService } from "../cart/coupons.service.js";
import { computeSubOrderCommissionSplit } from "../ledger/ledger.service.js";
import {
  PENDING_PROVIDER_ORDER_PREFIX,
  PaymentsService,
  type RazorpayCheckoutDetails,
} from "../payments/payments.service.js";

export interface OrderItemView {
  id: string;
  variantId: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitMrpPaise: string;
  unitPricePaise: string;
  lineTotalPaise: string;
}

export interface SubOrderView {
  id: string;
  subOrderNumber: string;
  sellerId: string;
  status: string;
  subtotalPaise: string;
  deliveryFeePaise: string;
  commissionBps: number;
  commissionPaise: string;
  sellerNetPaise: string;
  items: OrderItemView[];
}

export interface OrderView {
  id: string;
  orderNumber: string;
  status: string;
  idempotencyKey: string;
  subtotalPaise: string;
  deliveryFeePaise: string;
  discountPaise: string;
  totalPaise: string;
  couponCode: string | null;
  addressSnapshot: Prisma.JsonValue;
  createdAt: Date;
  subOrders: SubOrderView[];
}

interface LockedVariantRow {
  id: string;
  product_id: string;
  sku: string;
  variant_name: string;
  mrp_paise: bigint;
  price_paise: bigint;
  stock_quantity: number;
  is_active: boolean;
}

const ORDER_INCLUDE = {
  subOrders: {
    orderBy: { createdAt: "asc" as const },
    include: {
      items: {
        orderBy: { createdAt: "asc" as const },
      },
    },
  },
  payments: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
};

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

function toOrderView(order: OrderWithRelations): OrderView {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    idempotencyKey: order.idempotencyKey,
    subtotalPaise: order.subtotalPaise.toString(),
    deliveryFeePaise: order.deliveryFeePaise.toString(),
    discountPaise: order.discountPaise.toString(),
    totalPaise: order.totalPaise.toString(),
    couponCode: order.couponCode,
    addressSnapshot: order.addressSnapshot,
    createdAt: order.createdAt,
    subOrders: order.subOrders.map((so) => ({
      id: so.id,
      subOrderNumber: so.subOrderNumber,
      sellerId: so.sellerId,
      status: so.status,
      subtotalPaise: so.subtotalPaise.toString(),
      deliveryFeePaise: so.deliveryFeePaise.toString(),
      commissionBps: so.commissionBps,
      commissionPaise: so.commissionPaise.toString(),
      sellerNetPaise: so.sellerNetPaise.toString(),
      items: so.items.map((item) => ({
        id: item.id,
        variantId: item.variantId,
        productTitle: item.productTitle,
        variantName: item.variantName,
        sku: item.sku,
        quantity: item.quantity,
        unitMrpPaise: item.unitMrpPaise.toString(),
        unitPricePaise: item.unitPricePaise.toString(),
        lineTotalPaise: item.lineTotalPaise.toString(),
      })),
    })),
  };
}

function generateOrderRef(prefix: string): string {
  const year = new Date().getUTCFullYear();
  return `${prefix}-${year}-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly couponsService: CouponsService,
    private readonly auditLogService: AuditLogService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private async resolveCheckoutPayment(
    order: OrderWithRelations,
  ): Promise<RazorpayCheckoutDetails> {
    const payment = order.payments[0];
    if (!payment) {
      throw new InternalServerErrorException({
        code: "PAYMENT_RECORD_MISSING",
        message: `Missing payment record for order ${order.id}`,
      });
    }
    if (!payment.providerOrderId.startsWith(PENDING_PROVIDER_ORDER_PREFIX)) {
      return {
        razorpayOrderId: payment.providerOrderId,
        amountPaise: payment.amountPaise.toString(),
        currency: payment.currency,
        keyId: this.paymentsService.keyId,
      };
    }
    return this.paymentsService.createGatewayOrderForOrder({
      id: order.id,
      totalPaise: order.totalPaise,
      paymentId: payment.id,
    });
  }

  async checkout(
    actor: { userId: string; role: UserRole },
    input: CheckoutInput,
    rawIdempotencyKey: string | undefined,
    ipAddress: string | null,
  ): Promise<{ order: OrderView; razorpay: RazorpayCheckoutDetails; replayed: boolean }> {
    const idempotencyKey = rawIdempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new BadRequestException({
        code: "IDEMPOTENCY_KEY_REQUIRED",
        message: "Idempotency-Key header is required (8-128 characters)",
      });
    }

    // Fast-path idempotency check
    const existingOrder = await this.prisma.order.findUnique({
      where: { idempotencyKey },
      include: ORDER_INCLUDE,
    });
    if (existingOrder) {
      if (existingOrder.userId !== actor.userId) {
        throw new ConflictException({
          code: "IDEMPOTENCY_KEY_CONFLICT",
          message: "Idempotency-Key is already in use",
        });
      }
      const razorpay = await this.resolveCheckoutPayment(existingOrder);
      return { order: toOrderView(existingOrder), razorpay, replayed: true };
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // 1. Verify address ownership & pincode serviceability
        const address = await tx.address.findFirst({
          where: { id: input.addressId, userId: actor.userId },
        });
        if (!address) {
          throw new NotFoundException({
            code: "ADDRESS_NOT_FOUND",
            message: "Delivery address not found",
          });
        }

        const pincode = await tx.serviceablePincode.findUnique({
          where: { pincode: address.pincode },
          select: { id: true, cityId: true, areaName: true, isServiceable: true },
        });
        if (!pincode || !pincode.isServiceable) {
          throw new UnprocessableEntityException({
            code: "PINCODE_NOT_SERVICEABLE",
            message: `Pincode ${address.pincode} is not currently serviceable`,
          });
        }

        // 2. Load user's cart
        const cart = await tx.cart.findUnique({
          where: { userId: actor.userId },
          include: {
            items: {
              include: {
                variant: {
                  include: {
                    product: {
                      select: {
                        id: true,
                        title: true,
                        sellerId: true,
                        seller: {
                          select: { id: true, commissionBps: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        });

        if (!cart || cart.items.length === 0) {
          throw new BadRequestException({
            code: "CART_EMPTY",
            message: "Cannot checkout with an empty cart",
          });
        }

        // 3. Deadlock-free deterministic row lock via SELECT ... FOR UPDATE ORDER BY id
        const sortedVariantIds = [...new Set(cart.items.map((i) => i.variantId))].sort();
        const lockedRows = await tx.$queryRaw<LockedVariantRow[]>`
          SELECT id, product_id, sku, variant_name, mrp_paise, price_paise, stock_quantity, is_active
          FROM product_variants
          WHERE id = ANY(${sortedVariantIds}::uuid[])
          ORDER BY id ASC
          FOR UPDATE
        `;
        const lockedById = new Map<string, LockedVariantRow>(
          lockedRows.map((row) => [row.id, row]),
        );

        // 4. Re-verify stock on locked rows and group by seller
        type GroupEntry = {
          sellerId: string;
          commissionBps: number;
          subtotalPaise: bigint;
          deliveryFeePaise: bigint;
          items: Array<{
            variantId: string;
            productTitle: string;
            variantName: string;
            sku: string;
            quantity: number;
            unitMrpPaise: bigint;
            unitPricePaise: bigint;
            lineTotalPaise: bigint;
          }>;
        };
        const sellerGroups = new Map<string, GroupEntry>();
        let orderSubtotalPaise = 0n;

        for (const item of cart.items) {
          const locked = lockedById.get(item.variantId);
          if (!locked || !locked.is_active) {
            throw new NotFoundException({
              code: "VARIANT_NOT_FOUND",
              message: "One or more cart items are no longer available",
            });
          }
          if (locked.stock_quantity < item.quantity) {
            throw new ConflictException({
              code: "INSUFFICIENT_STOCK",
              message: `Insufficient stock for SKU ${locked.sku} (available: ${locked.stock_quantity}, requested: ${item.quantity})`,
            });
          }

          const unitMrpPaise = BigInt(locked.mrp_paise);
          const unitPricePaise = BigInt(locked.price_paise);
          const lineTotalPaise = unitPricePaise * BigInt(item.quantity);
          orderSubtotalPaise += lineTotalPaise;

          const seller = item.variant.product.seller;
          let group = sellerGroups.get(seller.id);
          if (!group) {
            group = {
              sellerId: seller.id,
              commissionBps: seller.commissionBps,
              subtotalPaise: 0n,
              deliveryFeePaise: 0n,
              items: [],
            };
            sellerGroups.set(seller.id, group);
          }

          group.subtotalPaise += lineTotalPaise;
          group.items.push({
            variantId: locked.id,
            productTitle: item.variant.product.title,
            variantName: locked.variant_name,
            sku: locked.sku,
            quantity: item.quantity,
            unitMrpPaise,
            unitPricePaise,
            lineTotalPaise,
          });
        }

        // 5. Decrement stock atomically on locked variants
        for (const item of cart.items) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stockQuantity: { decrement: item.quantity } },
          });
        }

        // 6. Compute seller delivery fees strictly from DB (seller_service_areas)
        let orderDeliveryFeePaise = 0n;
        for (const group of sellerGroups.values()) {
          const serviceArea = await tx.sellerServiceArea.findUnique({
            where: {
              sellerId_pincodeId: {
                sellerId: group.sellerId,
                pincodeId: pincode.id,
              },
            },
            select: {
              deliveryFeePaise: true,
              freeDeliveryAbovePaise: true,
              isActive: true,
            },
          });
          if (serviceArea && serviceArea.isActive) {
            const isFree =
              serviceArea.freeDeliveryAbovePaise !== null &&
              group.subtotalPaise >= serviceArea.freeDeliveryAbovePaise;
            group.deliveryFeePaise = isFree ? 0n : serviceArea.deliveryFeePaise;
          }
          orderDeliveryFeePaise += group.deliveryFeePaise;
        }

        // 7. Validate & apply optional coupon (BigInt math only)
        let discountPaise = 0n;
        let appliedCouponCode: string | null = null;
        if (input.couponCode) {
          const couponResult = await this.couponsService.validateAndCalculate(
            input.couponCode,
            orderSubtotalPaise,
            tx,
          );
          discountPaise = couponResult.discountPaise;
          appliedCouponCode = couponResult.code;

          await tx.coupon.update({
            where: { id: couponResult.couponId },
            data: { usedCount: { increment: 1 } },
          });
        }

        const orderTotalPaise = orderSubtotalPaise + orderDeliveryFeePaise - discountPaise;

        // 8. Build immutable address snapshot
        const addressSnapshot: Prisma.InputJsonValue = {
          label: address.label,
          recipientName: address.recipientName,
          recipientPhone: address.recipientPhone,
          line1: address.line1,
          line2: address.line2,
          landmark: address.landmark,
          cityId: address.cityId,
          areaName: pincode.areaName,
          pincode: address.pincode,
        };

        // 9. Create parent Order, per-seller SubOrders, and immutable OrderItems
        const order = await tx.order.create({
          data: {
            orderNumber: generateOrderRef("PS"),
            userId: actor.userId,
            cityId: pincode.cityId,
            idempotencyKey,
            status: "PENDING_PAYMENT",
            subtotalPaise: orderSubtotalPaise,
            deliveryFeePaise: orderDeliveryFeePaise,
            discountPaise,
            totalPaise: orderTotalPaise,
            couponCode: appliedCouponCode,
            addressSnapshot,
            expiresAt: new Date(Date.now() + 15 * 60 * 1000),
            subOrders: {
              create: [...sellerGroups.values()].map((group) => {
                const { commissionPaise, sellerNetPaise } = computeSubOrderCommissionSplit(
                  group.subtotalPaise,
                  group.commissionBps,
                );
                return {
                  subOrderNumber: generateOrderRef("SUB"),
                  sellerId: group.sellerId,
                  status: "PENDING_PAYMENT",
                  subtotalPaise: group.subtotalPaise,
                  deliveryFeePaise: group.deliveryFeePaise,
                  commissionBps: group.commissionBps,
                  commissionPaise,
                  sellerNetPaise,
                  items: {
                    create: group.items.map((item) => ({
                      variantId: item.variantId,
                      productTitle: item.productTitle,
                      variantName: item.variantName,
                      sku: item.sku,
                      quantity: item.quantity,
                      unitMrpPaise: item.unitMrpPaise,
                      unitPricePaise: item.unitPricePaise,
                      lineTotalPaise: item.lineTotalPaise,
                    })),
                  },
                };
              }),
            },
          },
          include: ORDER_INCLUDE,
        });

        // 9b. Persist initial PENDING payment row (placeholder providerOrderId updated after tx commit)
        const payment = await tx.payment.create({
          data: {
            orderId: order.id,
            provider: "RAZORPAY",
            providerOrderId: `${PENDING_PROVIDER_ORDER_PREFIX}${order.id}`,
            amountPaise: orderTotalPaise,
            currency: "INR",
            status: "PENDING",
          },
        });

        // 10. Clear user's cart items
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

        // 11. Record immutable audit log
        await this.auditLogService.record(
          {
            actorId: actor.userId,
            actorRole: actor.role,
            action: "ORDER_CHECKOUT_CREATED",
            entityType: "Order",
            entityId: order.id,
            metadata: {
              orderNumber: order.orderNumber,
              subOrderCount: order.subOrders.length,
              subtotalPaise: orderSubtotalPaise.toString(),
              discountPaise: discountPaise.toString(),
              totalPaise: orderTotalPaise.toString(),
              couponCode: appliedCouponCode,
            },
            ipAddress,
          },
          tx,
        );

        return { order, paymentId: payment.id };
      });

      // Phase 2 (outside DB transaction): create Razorpay order so FOR UPDATE locks are never held across HTTP
      const razorpay = await this.paymentsService.createGatewayOrderForOrder({
        id: created.order.id,
        totalPaise: created.order.totalPaise,
        paymentId: created.paymentId,
      });

      return { order: toOrderView(created.order), razorpay, replayed: false };
    } catch (err) {
      // Handle concurrent duplicate Idempotency-Key race gracefully
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "P2002"
      ) {
        const winner = await this.prisma.order.findUnique({
          where: { idempotencyKey },
          include: ORDER_INCLUDE,
        });
        if (winner && winner.userId === actor.userId) {
          const razorpay = await this.resolveCheckoutPayment(winner);
          return { order: toOrderView(winner), razorpay, replayed: true };
        }
      }
      throw err;
    }
  }
}
