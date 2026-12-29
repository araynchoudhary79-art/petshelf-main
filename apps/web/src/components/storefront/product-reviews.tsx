"use client";

import { Badge, Card, CardContent, Skeleton } from "@/components/ui";
import { useProductReviewsQuery } from "@/lib/reviews-wishlist";
import { RatingStars } from "./rating-stars";
import { EmptyState, ErrorState } from "./state-feedback";

export interface ProductReviewsProps {
  productId: string;
  rating: number;
  reviewCount: number;
}

export function ProductReviews({ productId, rating, reviewCount }: ProductReviewsProps) {
  const query = useProductReviewsQuery(productId);
  const reviews = query.data ?? [];

  return (
    <section aria-labelledby="reviews-heading" className="space-y-4 border-t border-slate-200 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="reviews-heading" className="text-xl font-semibold text-slate-900">
            Verified Reviews
          </h2>
          <p className="text-xs text-slate-600">Feedback from verified PetShelf buyers in Jaipur</p>
        </div>
        <RatingStars rating={rating} reviewCount={reviewCount} size="md" />
      </div>

      {query.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load reviews"
          description="Please try again in a moment."
          actionLabel="Retry"
          onAction={() => void query.refetch()}
        />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="No reviews yet"
          description="Be the first verified buyer to review this product."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {reviews.map((review) => (
            <Card key={review.id}>
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{review.authorName}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(review.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  {review.verifiedPurchase ? (
                    <Badge variant="success" size="sm">
                      Verified Purchase
                    </Badge>
                  ) : null}
                </div>
                <RatingStars rating={review.rating} size="sm" />
                <p className="text-sm leading-relaxed text-slate-700">{review.comment}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
