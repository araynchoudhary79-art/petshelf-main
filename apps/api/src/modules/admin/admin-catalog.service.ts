import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { AuditLogService } from "../audit/audit-log.service.js";
import { BrandsService } from "../catalog/brands.service.js";
import { CategoriesService } from "../catalog/categories.service.js";
import { ProductsService } from "../catalog/products.service.js";
import { slugifyBusinessName } from "../sellers/sellers.service.js";
import type {
  AdminCreateBrandInput,
  AdminCreateCategoryInput,
  AdminModerateProductInput,
  AdminUpdateCategoryInput,
} from "./dto/admin.openapi.dto.js";

@Injectable()
export class AdminCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly categoriesService: CategoriesService,
    private readonly brandsService: BrandsService,
    private readonly productsService: ProductsService,
  ) {}

  async moderateProduct(
    adminUserId: string,
    productId: string,
    input: AdminModerateProductInput,
    ipAddress: string | null = null,
  ): Promise<{ id: string; status: string; rejectionReason: string | null }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.product.findUnique({
        where: { id: productId },
        include: {
          seller: { select: { id: true, kycStatus: true } },
          variants: { where: { isActive: true }, select: { id: true } },
        },
      });
      if (!existing) throw new NotFoundException("Product not found");
      if (existing.status === input.status) {
        throw new ConflictException(`Product is already ${input.status}`);
      }

      if (input.status === "APPROVED") {
        if (existing.variants.length === 0) {
          throw new BadRequestException("Cannot approve a product with zero active variants");
        }
        if (existing.seller.kycStatus !== "APPROVED") {
          throw new BadRequestException(
            "Cannot approve a product belonging to an unapproved seller",
          );
        }
      }

      const rejectionReason =
        input.status === "REJECTED" || input.status === "ARCHIVED" ? (input.reason ?? null) : null;

      const updated = await tx.product.update({
        where: { id: productId },
        data: { status: input.status, rejectionReason },
      });

      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: "PRODUCT_MODERATED",
          entityType: "PRODUCT",
          entityId: productId,
          metadata: {
            previousStatus: existing.status,
            newStatus: input.status,
            ...(input.reason ? { reason: input.reason } : {}),
          },
          ipAddress,
        },
        tx,
      );

      return {
        id: updated.id,
        slug: updated.slug,
        status: updated.status,
        rejectionReason: updated.rejectionReason,
      };
    });

    await this.productsService.invalidateProductPdpCache(result.slug);
    return { id: result.id, status: result.status, rejectionReason: result.rejectionReason };
  }

  async createCategory(
    adminUserId: string,
    input: AdminCreateCategoryInput,
    ipAddress: string | null = null,
  ) {
    const slug = input.slug ?? slugifyBusinessName(input.name);
    const duplicate = await this.prisma.category.findUnique({ where: { slug } });
    if (duplicate) {
      throw new ConflictException(`Category slug "${slug}" already exists`);
    }

    if (input.parentId) {
      const parent = await this.prisma.category.findUnique({ where: { id: input.parentId } });
      if (!parent) throw new BadRequestException("Parent category not found");
      if (parent.species !== "ALL" && input.species !== "ALL" && parent.species !== input.species) {
        throw new BadRequestException("Child category species must match parent category species");
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const cat = await tx.category.create({
        data: {
          name: input.name,
          slug,
          species: input.species,
          parentId: input.parentId ?? null,
          isActive: true,
        },
      });
      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: "CATEGORY_CREATED",
          entityType: "CATEGORY",
          entityId: cat.id,
          metadata: { slug: cat.slug, species: cat.species, parentId: cat.parentId },
          ipAddress,
        },
        tx,
      );
      return cat;
    });

    await this.categoriesService.invalidateCategoriesCache();
    return created;
  }

  async updateCategory(
    adminUserId: string,
    categoryId: string,
    input: AdminUpdateCategoryInput,
    ipAddress: string | null = null,
  ) {
    const existing = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!existing) throw new NotFoundException("Category not found");

    if (input.slug && input.slug !== existing.slug) {
      const dup = await this.prisma.category.findUnique({ where: { slug: input.slug } });
      if (dup) throw new ConflictException(`Category slug "${input.slug}" already exists`);
    }

    if (input.parentId) {
      if (input.parentId === categoryId) {
        throw new BadRequestException("Category cannot be its own parent");
      }
      const parent = await this.prisma.category.findUnique({ where: { id: input.parentId } });
      if (!parent) throw new BadRequestException("Parent category not found");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const cat = await tx.category.update({
        where: { id: categoryId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        },
      });
      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: "CATEGORY_UPDATED",
          entityType: "CATEGORY",
          entityId: cat.id,
          metadata: { slug: cat.slug, parentId: cat.parentId },
          ipAddress,
        },
        tx,
      );
      return cat;
    });

    await this.categoriesService.invalidateCategoriesCache();
    return updated;
  }

  async createBrand(
    adminUserId: string,
    input: AdminCreateBrandInput,
    ipAddress: string | null = null,
  ) {
    const slug = input.slug ?? slugifyBusinessName(input.name);
    const duplicate = await this.prisma.brand.findUnique({ where: { slug } });
    if (duplicate) {
      throw new ConflictException(`Brand slug "${slug}" already exists`);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const brand = await tx.brand.create({
        data: { name: input.name, slug, isActive: true },
      });
      await this.auditLog.record(
        {
          actorId: adminUserId,
          actorRole: "ADMIN",
          action: "BRAND_CREATED",
          entityType: "BRAND",
          entityId: brand.id,
          metadata: { name: brand.name, slug: brand.slug },
          ipAddress,
        },
        tx,
      );
      return brand;
    });

    await this.brandsService.invalidateBrandsCache();
    return created;
  }
}
