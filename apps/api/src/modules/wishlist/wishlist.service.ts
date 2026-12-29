import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";

export interface WishlistItemView {
  id: string;
  productId: string;
  createdAt: Date;
  product: {
    id: string;
    title: string;
    slug: string;
    species: string;
    minPricePaise: string;
    avgRating: number;
    reviewCount: number;
    status: string;
  };
}

@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<WishlistItemView[]> {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        product: {
          select: {
            id: true,
            title: true,
            slug: true,
            species: true,
            minPricePaise: true,
            avgRating: true,
            reviewCount: true,
            status: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      createdAt: row.createdAt,
      product: {
        ...row.product,
        minPricePaise: row.product.minPricePaise.toString(),
        avgRating: Number(row.product.avgRating),
      },
    }));
  }

  async add(userId: string, productId: string): Promise<WishlistItemView> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        title: true,
        slug: true,
        species: true,
        minPricePaise: true,
        avgRating: true,
        reviewCount: true,
        status: true,
      },
    });

    if (!product) {
      throw new NotFoundException({
        code: "PRODUCT_NOT_FOUND",
        message: "Product not found",
      });
    }

    const item = await this.prisma.wishlistItem.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId },
      update: {},
    });

    return {
      id: item.id,
      productId: item.productId,
      createdAt: item.createdAt,
      product: {
        ...product,
        minPricePaise: product.minPricePaise.toString(),
        avgRating: Number(product.avgRating),
      },
    };
  }

  async remove(userId: string, productId: string): Promise<{ deleted: true; productId: string }> {
    const result = await this.prisma.wishlistItem.deleteMany({
      where: { userId, productId },
    });

    if (result.count === 0) {
      throw new NotFoundException({
        code: "WISHLIST_ITEM_NOT_FOUND",
        message: "Product is not in your wishlist",
      });
    }

    return { deleted: true, productId };
  }
}
