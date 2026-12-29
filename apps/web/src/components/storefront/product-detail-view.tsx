"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Heart, MapPin, ShoppingBag } from "lucide-react";
import { useAuth } from "@/components/auth";
import { Badge, Button, Skeleton } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { addCartItem } from "@/lib/cart";
import { useProductDetailQuery } from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { cartKeys } from "@/lib/query-keys";
import {
  addWishlistItem,
  getReturnPolicyByCategory,
  removeWishlistItem,
} from "@/lib/reviews-wishlist";
import { useLocation } from "./location-context";
import { PriceDisplay } from "./price-display";
import { ProductGallery } from "./product-gallery";
import { ProductReviews } from "./product-reviews";
import { RatingStars } from "./rating-stars";
import { EmptyState, ErrorState } from "./state-feedback";

export interface ProductDetailViewProps {
  slug: string;
}

export function ProductDetailView({ slug }: ProductDetailViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useProductDetailQuery(slug);
  const { isAuthenticated } = useAuth();
  const { city, pinCode, openPinModal } = useLocation();
  const [selectedVariantId, setSelectedVariantId] = React.useState<string | null>(null);
  const [wishlisted, setWishlisted] = React.useState(false);
  const [wishlistBusy, setWishlistBusy] = React.useState(false);
  const [addingToCart, setAddingToCart] = React.useState(false);
  const [addedToCart, setAddedToCart] = React.useState(false);

  const product = query.data;
  const activeVariant =
    product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0] ?? null;

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <div className="space-y-4">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (query.isError) {
    if (query.error instanceof ApiClientError && query.error.status === 404) {
      return (
        <EmptyState
          title="Product not found"
          description="This item may have been removed or is unavailable in Jaipur launch stores."
        />
      );
    }
    return (
      <ErrorState
        title="Could not load product"
        description="Something went wrong while fetching product details."
        actionLabel="Retry"
        onAction={() => void query.refetch()}
      />
    );
  }

  if (!product) {
    return (
      <EmptyState
        title="Product not found"
        description="We could not find the product you requested."
      />
    );
  }

  const displayPricePaise = activeVariant?.pricePaise ?? product.pricePaise;
  const displayMrpPaise = activeVariant?.mrpPaise ?? product.mrpPaise;
  const isInStock = activeVariant ? activeVariant.inStock : product.inStock;
  const returnPolicy = getReturnPolicyByCategory(product.category);

  const handleAddToCart = async () => {
    if (!isAuthenticated) {
      router.push(`/login?next=${encodeURIComponent(`/products/${product.slug}`)}`);
      return;
    }
    if (!activeVariant || !isInStock) return;
    setAddingToCart(true);
    try {
      await addCartItem({
        productId: product.id,
        variantId: activeVariant.id,
        slug: product.slug,
        title: product.title,
        variantLabel: activeVariant.label,
        sellerId: product.sellerName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        sellerName: product.sellerName,
        unitPricePaise: activeVariant.pricePaise,
        stockQuantity: activeVariant.stockQuantity,
        quantity: 1,
      });
      await queryClient.invalidateQueries({ queryKey: cartKeys.detail() });
      setAddedToCart(true);
    } finally {
      setAddingToCart(false);
    }
  };

  const handleToggleWishlist = async () => {
    if (!isAuthenticated) {
      router.push(`/login?next=${encodeURIComponent(`/products/${product.slug}`)}`);
      return;
    }
    setWishlistBusy(true);
    try {
      if (wishlisted) {
        await removeWishlistItem(product.id);
        setWishlisted(false);
      } else {
        await addWishlistItem(product.id);
        setWishlisted(true);
      }
    } finally {
      setWishlistBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-600">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-brand-800 hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link
              href={`/species/${product.species}`}
              className="capitalize hover:text-brand-800 hover:underline"
            >
              {product.species}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="truncate font-medium text-slate-900">
            {product.title}
          </li>
        </ol>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
        <ProductGallery title={product.title} images={product.images} />

        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand" size="sm">
                {product.brandName}
              </Badge>
              <Badge variant={isInStock ? "success" : "danger"} size="sm">
                {isInStock ? "In stock" : "Out of stock"}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {product.title}
            </h1>
            <p className="text-sm text-slate-600">Sold by {product.sellerName}</p>
            <RatingStars rating={product.rating} reviewCount={product.reviewCount} size="md" />
          </div>

          <div className="space-y-1 border-y border-slate-200 py-4">
            <PriceDisplay
              pricePaise={displayPricePaise}
              {...(displayMrpPaise !== undefined ? { mrpPaise: displayMrpPaise } : {})}
            />
            {activeVariant ? (
              <p className="text-xs text-slate-500">SKU: {activeVariant.sku}</p>
            ) : null}
          </div>

          {product.variants.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-900">Select pack / size</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Product variants">
                {product.variants.map((variant) => {
                  const isSelected = activeVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-disabled={!variant.inStock || undefined}
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={cn(
                        "min-h-10 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700",
                        isSelected
                          ? "border-brand-700 bg-brand-50 text-brand-900"
                          : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
                        !variant.inStock && "border-dashed opacity-70",
                      )}
                    >
                      <span>{variant.label}</span>
                      {!variant.inStock ? (
                        <span className="ml-1.5 text-xs text-red-700">(Out of stock)</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-2 text-sm text-slate-800">
              <MapPin className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
              <span>
                {pinCode
                  ? `Delivering to ${city} — ${pinCode}`
                  : `Jaipur launch delivery (${city})`}
              </span>
            </div>
            <Button variant="outline" size="sm" onClick={openPinModal}>
              {pinCode ? "Change PIN" : "Check PIN"}
            </Button>
          </div>

          <div className="flex items-center gap-3">
            <Button
              size="lg"
              className="flex-1"
              disabled={!isInStock}
              isLoading={addingToCart}
              onClick={() => void handleAddToCart()}
              leftIcon={
                addedToCart ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />
              }
            >
              {!isInStock ? "Out of Stock" : addedToCart ? "Added to Cart" : "Add to Cart"}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={wishlistBusy}
              aria-pressed={wishlisted}
              aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
              onClick={() => void handleToggleWishlist()}
              className={cn(
                "shrink-0 px-4",
                wishlisted && "border-red-300 bg-red-50 text-red-700 hover:bg-red-100",
              )}
            >
              <Heart className={cn("h-5 w-5", wishlisted && "fill-red-600")} aria-hidden="true" />
            </Button>
          </div>
          {addedToCart ? (
            <Link
              href="/cart"
              className="inline-block text-sm font-medium text-brand-800 hover:underline"
            >
              View cart →
            </Link>
          ) : null}

          <details className="group rounded-xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-slate-900">
              <span>Return Policy — {returnPolicy.windowLabel}</span>
              <ChevronDown
                className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="border-t border-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-700">
              {returnPolicy.details}
            </p>
          </details>

          <div className="space-y-3 pt-2">
            <h2 className="text-base font-semibold text-slate-900">Description</h2>
            <p className="text-sm leading-relaxed text-slate-700">{product.description}</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
              {Object.entries(product.attributes).map(([key, value]) => (
                <div key={key}>
                  <dt className="text-xs font-medium text-slate-500">{key}</dt>
                  <dd className="capitalize text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <ProductReviews
        productId={product.id}
        rating={product.rating}
        reviewCount={product.reviewCount}
      />
    </div>
  );
}
