import Image from "next/image";
import Link from "next/link";
import { PawPrint } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PriceDisplay } from "./price-display";
import { RatingStars } from "./rating-stars";

export interface StorefrontProduct {
  id: string;
  slug: string;
  title: string;
  brandName: string;
  sellerName?: string | undefined;
  imageUrl?: string | null | undefined;
  pricePaise: number;
  mrpPaise?: number | undefined;
  rating: number;
  reviewCount?: number | undefined;
  badgeLabel?: string | undefined;
  inStock?: boolean | undefined;
}

export interface ProductCardProps {
  product: StorefrontProduct;
  className?: string;
}

export function ProductCard({ product, className }: ProductCardProps) {
  const inStock = product.inStock ?? true;

  return (
    <Card
      className={cn(
        "group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md",
        className,
      )}
    >
      <Link
        href={`/products/${product.slug}`}
        className="flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.title}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 text-brand-700/60">
              <PawPrint className="h-10 w-10" aria-hidden="true" />
            </div>
          )}
          <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            {product.badgeLabel ? (
              <Badge variant="brand" size="sm">
                {product.badgeLabel}
              </Badge>
            ) : null}
            {!inStock ? (
              <Badge variant="danger" size="sm">
                Out of stock
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-brand-800">{product.brandName}</p>
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 group-hover:text-brand-800">
              {product.title}
            </h3>
            {product.sellerName ? (
              <p className="truncate text-xs text-slate-500">Sold by {product.sellerName}</p>
            ) : null}
          </div>

          <RatingStars
            rating={product.rating}
            {...(product.reviewCount !== undefined ? { reviewCount: product.reviewCount } : {})}
          />

          <div className="mt-auto pt-1">
            <PriceDisplay
              pricePaise={product.pricePaise}
              {...(product.mrpPaise !== undefined ? { mrpPaise: product.mrpPaise } : {})}
            />
          </div>
        </div>
      </Link>
    </Card>
  );
}
