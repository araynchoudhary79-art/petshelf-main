import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";

export interface CartItemView {
  id: string;
  variantId: string;
  productId: string;
  productTitle: string;
  variantName: string;
  sku: string;
  quantity: number;
  mrpPaise: string;
  pricePaise: string;
  lineTotalPaise: string;
  stockQuantity: number;
  inStock: boolean;
}

export interface CartSellerGroupView {
  sellerId: string;
  sellerName: string;
  subtotalPaise: string;
  items: CartItemView[];
}

export interface CartView {
  itemCount: number;
  subtotalPaise: string;
  sellerGroups: CartSellerGroupView[];
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartView> {
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            variant: {
              include: {
                product: {
                  include: {
                    seller: {
                      select: { id: true, businessName: true },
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
      return { itemCount: 0, subtotalPaise: "0", sellerGroups: [] };
    }

    const groupMap = new Map<
      string,
      { sellerId: string; sellerName: string; subtotalPaise: bigint; items: CartItemView[] }
    >();

    let grandSubtotal = 0n;
    let totalItems = 0;

    for (const item of cart.items) {
      const variant = item.variant;
      const product = variant.product;
      const seller = product.seller;

      const lineTotal = variant.pricePaise * BigInt(item.quantity);
      grandSubtotal += lineTotal;
      totalItems += item.quantity;

      const view: CartItemView = {
        id: item.id,
        variantId: variant.id,
        productId: product.id,
        productTitle: product.title,
        variantName: variant.variantName,
        sku: variant.sku,
        quantity: item.quantity,
        mrpPaise: variant.mrpPaise.toString(),
        pricePaise: variant.pricePaise.toString(),
        lineTotalPaise: lineTotal.toString(),
        stockQuantity: variant.stockQuantity,
        inStock: variant.isActive && variant.stockQuantity >= item.quantity,
      };

      const existingGroup = groupMap.get(seller.id);
      if (existingGroup) {
        existingGroup.subtotalPaise += lineTotal;
        existingGroup.items.push(view);
      } else {
        groupMap.set(seller.id, {
          sellerId: seller.id,
          sellerName: seller.businessName,
          subtotalPaise: lineTotal,
          items: [view],
        });
      }
    }

    return {
      itemCount: totalItems,
      subtotalPaise: grandSubtotal.toString(),
      sellerGroups: [...groupMap.values()].map((g) => ({
        sellerId: g.sellerId,
        sellerName: g.sellerName,
        subtotalPaise: g.subtotalPaise.toString(),
        items: g.items,
      })),
    };
  }

  async addItem(userId: string, variantId: string, quantity: number): Promise<CartView> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: { id: true, isActive: true, stockQuantity: true },
    });

    if (!variant || !variant.isActive) {
      throw new NotFoundException({
        code: "VARIANT_NOT_FOUND",
        message: "Product variant not found or inactive",
      });
    }

    const cart = await this.prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: { id: true },
    });

    const existingItem = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      select: { id: true, quantity: true },
    });

    const nextQuantity = (existingItem?.quantity ?? 0) + quantity;
    if (nextQuantity > variant.stockQuantity) {
      throw new ConflictException({
        code: "INSUFFICIENT_STOCK",
        message: `Only ${variant.stockQuantity} unit(s) available in stock`,
      });
    }

    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      create: { cartId: cart.id, variantId, quantity: nextQuantity },
      update: { quantity: nextQuantity },
    });

    return this.getCart(userId);
  }

  async updateItem(userId: string, itemId: string, quantity: number): Promise<CartView> {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      include: {
        variant: { select: { id: true, isActive: true, stockQuantity: true } },
      },
    });

    if (!item) {
      throw new NotFoundException({
        code: "CART_ITEM_NOT_FOUND",
        message: "Cart item not found",
      });
    }

    if (!item.variant.isActive || quantity > item.variant.stockQuantity) {
      throw new ConflictException({
        code: "INSUFFICIENT_STOCK",
        message: `Only ${item.variant.stockQuantity} unit(s) available in stock`,
      });
    }

    await this.prisma.cartItem.update({
      where: { id: item.id },
      data: { quantity },
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartView> {
    const result = await this.prisma.cartItem.deleteMany({
      where: { id: itemId, cart: { userId } },
    });

    if (result.count === 0) {
      throw new NotFoundException({
        code: "CART_ITEM_NOT_FOUND",
        message: "Cart item not found",
      });
    }

    return this.getCart(userId);
  }
}
