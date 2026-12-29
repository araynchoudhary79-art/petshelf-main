import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { ProductsService } from "../catalog/products.service.js";
import type {
  CreateSellerProductInput,
  CreateSellerVariantInput,
  SellerProductItemDto,
  SellerProductsQuery,
  SellerVariantItemDto,
  SellerVariantInventoryResponseDto,
  UpdateSellerProductInput,
  UpdateSellerVariantInput,
  UpdateVariantInventoryInput,
} from "./dto/seller-portal.openapi.dto.js";
import { slugifyBusinessName } from "./sellers.service.js";

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    variants: true;
    media: { where: { isPrimary: true }; take: 1 };
  };
}>;

function computeActiveMinPrice(
  variants: ReadonlyArray<{ pricePaise: bigint; isActive: boolean }>,
): bigint {
  const active = variants.filter((v) => v.isActive);
  if (active.length === 0) return 0n;
  return active.reduce(
    (min, v) => (v.pricePaise < min ? v.pricePaise : min),
    active[0]!.pricePaise,
  );
}

function buildVariantAttributes(input: {
  gstRateBps?: number | undefined;
  expiryDate?: string | undefined;
  bestBeforeNotes?: string | undefined;
}): Prisma.InputJsonObject {
  return {
    ...(input.gstRateBps !== undefined ? { gstRateBps: input.gstRateBps } : {}),
    ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate } : {}),
    ...(input.bestBeforeNotes !== undefined ? { bestBeforeNotes: input.bestBeforeNotes } : {}),
  };
}

@Injectable()
export class SellerProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly queueProducer: QueueProducerService,
    private readonly productsService: ProductsService,
  ) {}

  async listProducts(
    userId: string,
    query: SellerProductsQuery,
  ): Promise<{ data: SellerProductItemDto[]; meta: PaginationMetaDto }> {
    const seller = await this.requireApprovedSeller(userId);
    const where: Prisma.ProductWhereInput = {
      sellerId: seller.id,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: "desc" },
        include: {
          variants: true,
          media: { where: { isPrimary: true }, take: 1 },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toProductDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async createProduct(
    userId: string,
    actorRole: string,
    input: CreateSellerProductInput,
    ipAddress: string | null = null,
  ): Promise<SellerProductItemDto> {
    const seller = await this.requireApprovedSeller(userId);
    const [category, brand] = await Promise.all([
      this.prisma.category.findUnique({ where: { id: input.categoryId } }),
      this.prisma.brand.findUnique({ where: { id: input.brandId } }),
    ]);
    if (!category) throw new BadRequestException("Invalid categoryId");
    if (!brand) throw new BadRequestException("Invalid brandId");
    if (category.species !== "ALL" && category.species !== input.species) {
      throw new BadRequestException("Category species does not match product species");
    }

    const baseSlug = input.slug ?? slugifyBusinessName(input.title);
    const existingSlug = await this.prisma.product.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${randomBytes(3).toString("hex")}` : baseSlug;

    const initialVariants = input.variants ?? [];
    const minPricePaise = computeActiveMinPrice(
      initialVariants.map((v) => ({ pricePaise: BigInt(v.pricePaise), isActive: v.isActive })),
    );
    const status = input.submitForModeration ? "PENDING_APPROVAL" : "DRAFT";

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerId: seller.id,
          categoryId: input.categoryId,
          brandId: input.brandId,
          title: input.title,
          slug,
          description: input.description,
          species: input.species,
          status,
          minPricePaise,
          ...(initialVariants.length > 0
            ? {
                variants: {
                  create: initialVariants.map((v) => ({
                    sku: v.sku,
                    variantName: v.label,
                    attributes: buildVariantAttributes(v),
                    mrpPaise: BigInt(v.mrpPaise),
                    pricePaise: BigInt(v.pricePaise),
                    stockQuantity: v.stockQuantity,
                    weightGrams: v.weightGrams ?? null,
                    isActive: v.isActive,
                  })),
                },
              }
            : {}),
        },
        include: {
          variants: true,
          media: { where: { isPrimary: true }, take: 1 },
        },
      });

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole: actorRole === "ADMIN" ? "ADMIN" : "SELLER",
          action: "SELLER_PRODUCT_CREATED",
          entityType: "PRODUCT",
          entityId: product.id,
          metadata: { sellerId: seller.id, status, variantCount: initialVariants.length },
          ipAddress,
        },
        tx,
      );

      return product;
    });

    return this.toProductDto(created);
  }

  async updateProduct(
    userId: string,
    productId: string,
    input: UpdateSellerProductInput,
  ): Promise<SellerProductItemDto> {
    const seller = await this.requireApprovedSeller(userId);
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw new NotFoundException("Product not found");
    if (existing.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot modify a product owned by another seller");
    }

    if (input.status === "APPROVED" || input.status === "REJECTED") {
      throw new ForbiddenException("Sellers cannot directly approve or reject products");
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.brandId !== undefined ? { brandId: input.brandId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: {
        variants: true,
        media: { where: { isPrimary: true }, take: 1 },
      },
    });

    await this.productsService.invalidateProductPdpCache(existing.slug);
    return this.toProductDto(updated);
  }

  async deleteProduct(
    userId: string,
    productId: string,
  ): Promise<{ deleted: boolean; archived: boolean; id: string }> {
    const seller = await this.requireApprovedSeller(userId);
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw new NotFoundException("Product not found");
    if (existing.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot delete a product owned by another seller");
    }

    const orderItemCount = await this.prisma.orderItem.count({
      where: { variant: { productId } },
    });

    if (orderItemCount > 0) {
      await this.prisma.product.update({
        where: { id: productId },
        data: { status: "ARCHIVED" },
      });
      await this.productsService.invalidateProductPdpCache(existing.slug);
      return { deleted: false, archived: true, id: productId };
    }

    await this.prisma.product.delete({ where: { id: productId } });
    await this.productsService.invalidateProductPdpCache(existing.slug);
    return { deleted: true, archived: false, id: productId };
  }

  async createVariant(
    userId: string,
    productId: string,
    input: CreateSellerVariantInput,
  ): Promise<SellerVariantItemDto> {
    const seller = await this.requireApprovedSeller(userId);
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException("Product not found");
    if (product.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot add variants to a product owned by another seller");
    }

    const duplicateSku = await this.prisma.productVariant.findUnique({ where: { sku: input.sku } });
    if (duplicateSku) {
      throw new ConflictException(`SKU "${input.sku}" is already in use`);
    }

    const variant = await this.prisma.$transaction(async (tx) => {
      const created = await tx.productVariant.create({
        data: {
          productId,
          sku: input.sku,
          variantName: input.label,
          attributes: buildVariantAttributes(input),
          mrpPaise: BigInt(input.mrpPaise),
          pricePaise: BigInt(input.pricePaise),
          stockQuantity: input.stockQuantity,
          weightGrams: input.weightGrams ?? null,
          isActive: input.isActive,
        },
      });

      const allVariants = await tx.productVariant.findMany({ where: { productId } });
      await tx.product.update({
        where: { id: productId },
        data: { minPricePaise: computeActiveMinPrice(allVariants) },
      });

      return created;
    });

    await this.productsService.invalidateProductPdpCache(product.slug);
    return this.toVariantDto(variant);
  }

  async updateVariant(
    userId: string,
    variantId: string,
    input: UpdateSellerVariantInput,
  ): Promise<SellerVariantItemDto> {
    const seller = await this.requireApprovedSeller(userId);
    const existing = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { select: { id: true, slug: true, title: true, sellerId: true } } },
    });
    if (!existing) throw new NotFoundException("Variant not found");
    if (existing.product.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot update a variant owned by another seller");
    }

    const mergedPrice = input.pricePaise ?? Number(existing.pricePaise);
    const mergedMrp = input.mrpPaise ?? Number(existing.mrpPaise);
    if (mergedPrice > mergedMrp) {
      throw new BadRequestException("pricePaise must be less than or equal to mrpPaise");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.label !== undefined ? { variantName: input.label } : {}),
          ...(input.mrpPaise !== undefined ? { mrpPaise: BigInt(input.mrpPaise) } : {}),
          ...(input.pricePaise !== undefined ? { pricePaise: BigInt(input.pricePaise) } : {}),
          ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
          ...(input.weightGrams !== undefined ? { weightGrams: input.weightGrams } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      const allVariants = await tx.productVariant.findMany({
        where: { productId: existing.product.id },
      });
      await tx.product.update({
        where: { id: existing.product.id },
        data: { minPricePaise: computeActiveMinPrice(allVariants) },
      });

      return row;
    });

    await this.productsService.invalidateProductPdpCache(existing.product.slug);

    if (input.stockQuantity !== undefined) {
      const attrs =
        typeof existing.attributes === "object" &&
        existing.attributes !== null &&
        !Array.isArray(existing.attributes)
          ? (existing.attributes as Record<string, unknown>)
          : {};
      const threshold = typeof attrs.lowStockThreshold === "number" ? attrs.lowStockThreshold : 5;
      await this.maybeEnqueueLowStockAlert({
        email: seller.email,
        variantId: updated.id,
        productTitle: existing.product.title,
        variantName: updated.variantName,
        sku: updated.sku,
        previousStock: existing.stockQuantity,
        newStock: updated.stockQuantity,
        lowStockThreshold: threshold,
      });
    }

    return this.toVariantDto(updated);
  }

  async updateVariantInventory(
    userId: string,
    actorRole: string,
    variantId: string,
    input: UpdateVariantInventoryInput,
    ipAddress: string | null = null,
  ): Promise<SellerVariantInventoryResponseDto> {
    const seller = await this.requireApprovedSeller(userId);
    const existing = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { select: { id: true, slug: true, title: true, sellerId: true } } },
    });
    if (!existing) throw new NotFoundException("Variant not found");
    if (existing.product.sellerId !== seller.id) {
      throw new ForbiddenException("Cannot update inventory for a variant owned by another seller");
    }

    const previousPrice = Number(existing.pricePaise);
    const previousMrp = Number(existing.mrpPaise);
    const mergedPrice = input.pricePaise ?? previousPrice;
    const mergedMrp = input.mrpPaise ?? previousMrp;
    if (mergedPrice > mergedMrp) {
      throw new BadRequestException("pricePaise must be less than or equal to mrpPaise");
    }

    const existingAttrs =
      typeof existing.attributes === "object" &&
      existing.attributes !== null &&
      !Array.isArray(existing.attributes)
        ? (existing.attributes as Record<string, unknown>)
        : {};
    const existingThreshold =
      typeof existingAttrs.lowStockThreshold === "number" ? existingAttrs.lowStockThreshold : 5;
    const lowStockThreshold = input.lowStockThreshold ?? existingThreshold;
    const isLowStock = input.stockQuantity <= lowStockThreshold;
    const priceChanged = input.pricePaise !== undefined && input.pricePaise !== previousPrice;

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          stockQuantity: input.stockQuantity,
          ...(input.pricePaise !== undefined ? { pricePaise: BigInt(input.pricePaise) } : {}),
          ...(input.mrpPaise !== undefined ? { mrpPaise: BigInt(input.mrpPaise) } : {}),
          attributes: { ...existingAttrs, lowStockThreshold } as Prisma.InputJsonObject,
        },
      });

      if (priceChanged) {
        const allVariants = await tx.productVariant.findMany({
          where: { productId: existing.product.id },
        });
        await tx.product.update({
          where: { id: existing.product.id },
          data: { minPricePaise: computeActiveMinPrice(allVariants) },
        });
      }

      await this.auditLog.record(
        {
          actorId: userId,
          actorRole: actorRole === "ADMIN" ? "ADMIN" : "SELLER",
          action: "VARIANT_INVENTORY_UPDATED",
          entityType: "PRODUCT_VARIANT",
          entityId: variantId,
          metadata: {
            previousStock: existing.stockQuantity,
            newStock: input.stockQuantity,
            previousPricePaise: previousPrice,
            newPricePaise: mergedPrice,
            lowStockThreshold,
            isLowStock,
          },
          ipAddress,
        },
        tx,
      );

      return row;
    });

    await this.productsService.invalidateProductPdpCache(existing.product.slug);
    await this.maybeEnqueueLowStockAlert({
      email: seller.email,
      variantId: updated.id,
      productTitle: existing.product.title,
      variantName: updated.variantName,
      sku: updated.sku,
      previousStock: existing.stockQuantity,
      newStock: input.stockQuantity,
      lowStockThreshold,
    });

    return {
      ...this.toVariantDto(updated),
      lowStockThreshold,
      isLowStock,
    };
  }

  private async maybeEnqueueLowStockAlert(params: {
    email: string | null;
    variantId: string;
    productTitle: string;
    variantName: string;
    sku: string;
    previousStock: number;
    newStock: number;
    lowStockThreshold: number;
  }): Promise<void> {
    if (!params.email) return;
    const crossedThreshold =
      params.newStock <= params.lowStockThreshold &&
      params.previousStock > params.lowStockThreshold;
    const hitZero = params.newStock === 0 && params.previousStock > 0;
    if (!crossedThreshold && !hitZero) return;

    await this.queueProducer.enqueueNotification(
      {
        channel: "EMAIL",
        recipient: params.email,
        template: "SELLER_LOW_STOCK_ALERT",
        data: {
          productTitle: params.productTitle,
          variantName: params.variantName,
          sku: params.sku,
          stockQuantity: params.newStock,
          lowStockThreshold: params.lowStockThreshold,
        },
      },
      { jobId: `low-stock:${params.variantId}:${params.newStock}` },
    );
  }

  private async requireApprovedSeller(
    userId: string,
  ): Promise<{ id: string; email: string | null }> {
    const seller = await this.prisma.seller.findUnique({
      where: { userId },
      select: {
        id: true,
        kycStatus: true,
        isActive: true,
        user: { select: { email: true } },
      },
    });
    if (!seller) throw new NotFoundException("Seller profile not found");
    if (seller.kycStatus !== "APPROVED" || !seller.isActive) {
      throw new ForbiddenException("Approved active seller account required");
    }
    return { id: seller.id, email: seller.user?.email ?? null };
  }

  private toVariantDto(v: {
    id: string;
    productId: string;
    sku: string;
    variantName: string;
    mrpPaise: bigint;
    pricePaise: bigint;
    stockQuantity: number;
    weightGrams: number | null;
    isActive: boolean;
  }): SellerVariantItemDto {
    return {
      id: v.id,
      productId: v.productId,
      sku: v.sku,
      label: v.variantName,
      mrpPaise: Number(v.mrpPaise),
      pricePaise: Number(v.pricePaise),
      stockQuantity: v.stockQuantity,
      weightGrams: v.weightGrams,
      isActive: v.isActive,
    };
  }

  private toProductDto(row: ProductWithRelations): SellerProductItemDto {
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      species: row.species,
      status: row.status,
      minPricePaise: Number(row.minPricePaise),
      variants: row.variants.map((v) => this.toVariantDto(v)),
      thumbnailUrl: row.media[0]?.url ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
