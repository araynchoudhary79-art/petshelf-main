"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart, Trash2 } from "lucide-react";
import { EmptyState, ErrorState, ProductCard } from "@/components/storefront";
import { Button, Skeleton } from "@/components/ui";
import { wishlistKeys } from "@/lib/query-keys";
import { removeWishlistItem, useWishlistQuery } from "@/lib/reviews-wishlist";

export default function WishlistPage() {
  const queryClient = useQueryClient();
  const wishlistQuery = useWishlistQuery();

  const removeMutation = useMutation({
    mutationFn: (productId: string) => removeWishlistItem(productId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: wishlistKeys.list() }),
  });

  const items = wishlistQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Wishlist</h1>
        <p className="mt-1 text-sm text-slate-600">
          Save your pet&apos;s favorite food, toys, and grooming essentials.
        </p>
      </div>

      {wishlistQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : wishlistQuery.isError ? (
        <ErrorState
          title="Could not load wishlist"
          description="Something went wrong while fetching your saved items."
          actionLabel="Retry"
          onAction={() => void wishlistQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <>
          <EmptyState
            icon={<Heart className="h-5 w-5" aria-hidden="true" />}
            title="Your wishlist is empty"
            description="Explore PetShelf and save products you want to pick up later."
          />
          <div className="text-center">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              Browse storefront
            </Link>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.productId} className="flex flex-col gap-2">
              <ProductCard
                product={{
                  id: item.productId,
                  slug: item.slug,
                  title: item.title,
                  brandName: item.brandName,
                  sellerName: item.sellerName,
                  imageUrl: item.imageUrl,
                  pricePaise: item.pricePaise,
                  mrpPaise: item.mrpPaise,
                  rating: item.rating,
                  reviewCount: item.reviewCount,
                  inStock: item.inStock,
                }}
              />
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                isLoading={removeMutation.isPending && removeMutation.variables === item.productId}
                onClick={() => removeMutation.mutate(item.productId)}
                className="text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                Remove from Wishlist
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
