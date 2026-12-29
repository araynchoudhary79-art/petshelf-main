"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Star } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { extractFieldErrors } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { catalogKeys, reviewKeys } from "@/lib/query-keys";
import { submitProductReview, SubmitReviewSchema } from "@/lib/reviews-wishlist";

export interface WriteReviewModalProps {
  open: boolean;
  onClose: () => void;
  productId: string;
  productTitle: string;
  orderId: string;
  subOrderId: string;
}

export function WriteReviewModal({
  open,
  onClose,
  productId,
  productTitle,
  orderId,
  subOrderId,
}: WriteReviewModalProps) {
  const queryClient = useQueryClient();
  const [rating, setRating] = React.useState(0);
  const [title, setTitle] = React.useState("");
  const [comment, setComment] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const wasOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpenRef.current) {
      setRating(0);
      setTitle("");
      setComment("");
      setFieldErrors({});
      setServerError(null);
      setSubmitted(false);
    }
    wasOpenRef.current = open;
  }, [open]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const parsed = SubmitReviewSchema.safeParse({
      rating,
      ...(title.trim() ? { title: title.trim() } : {}),
      comment,
    });

    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await submitProductReview({
        productId,
        orderId,
        subOrderId,
        rating: parsed.data.rating,
        ...(parsed.data.title ? { title: parsed.data.title } : {}),
        comment: parsed.data.comment,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewKeys.byProduct(productId) }),
        queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
      ]);
      setSubmitted(true);
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : "Could not submit review. Please retry.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Write a Verified Review"
      description={productTitle}
      size="sm"
      footer={
        submitted ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="write-review-form" isLoading={isSubmitting}>
              Submit Review
            </Button>
          </>
        )
      }
    >
      <div aria-live="polite" aria-atomic="true">
        {submitted ? (
          <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
            <p>Thank you! Your verified review has been submitted.</p>
          </div>
        ) : (
          <form
            id="write-review-form"
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-900">Your rating</span>
              <Badge variant="success" size="sm">
                Verified Purchase
              </Badge>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                    aria-pressed={rating === star}
                    onClick={() => {
                      setRating(star);
                      if (fieldErrors.rating) {
                        setFieldErrors((prev) => ({ ...prev, rating: "" }));
                      }
                    }}
                    className="rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <Star
                      className={cn(
                        "h-6 w-6",
                        star <= rating ? "fill-amber-500 text-amber-500" : "text-slate-300",
                      )}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
              {fieldErrors.rating ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {fieldErrors.rating}
                </p>
              ) : null}
            </div>

            <Input
              label="Review title (optional)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              placeholder="Great quality for my dog"
            />

            <div className="space-y-1.5">
              <label htmlFor="review-comment" className="block text-sm font-medium text-slate-900">
                Your review
              </label>
              <textarea
                id="review-comment"
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                disabled={isSubmitting}
                placeholder="Share what you liked about the product and Jaipur delivery..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700"
              />
              {fieldErrors.comment ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {fieldErrors.comment}
                </p>
              ) : null}
            </div>

            {serverError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
              >
                {serverError}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </Modal>
  );
}
