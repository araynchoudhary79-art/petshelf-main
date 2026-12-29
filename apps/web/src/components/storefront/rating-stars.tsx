import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

export interface RatingStarsProps {
  rating: number;
  reviewCount?: number;
  size?: "sm" | "md";
  className?: string;
}

const iconSizes = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
} as const;

export function RatingStars({ rating, reviewCount, size = "sm", className }: RatingStarsProps) {
  const clamped = Math.max(0, Math.min(5, rating));
  const rounded = Math.round(clamped * 2) / 2;
  const label =
    reviewCount !== undefined
      ? `${clamped.toFixed(1)} out of 5 stars from ${reviewCount} reviews`
      : `${clamped.toFixed(1)} out of 5 stars`;

  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      <div role="img" aria-label={label} className="inline-flex items-center gap-0.5">
        {Array.from({ length: 5 }, (_, index) => {
          const fill = rounded - index;
          const isFull = fill >= 1;
          const isHalf = fill === 0.5;

          return (
            <span key={index} className={cn("relative inline-flex", iconSizes[size])}>
              <Star
                className={cn(iconSizes[size], "text-slate-300")}
                aria-hidden="true"
                strokeWidth={1.75}
              />
              {isFull ? (
                <Star
                  className={cn(iconSizes[size], "absolute inset-0 fill-amber-500 text-amber-500")}
                  aria-hidden="true"
                  strokeWidth={1.75}
                />
              ) : isHalf ? (
                <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                  <Star
                    className={cn(iconSizes[size], "fill-amber-500 text-amber-500")}
                    aria-hidden="true"
                    strokeWidth={1.75}
                  />
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
      {reviewCount !== undefined ? (
        <span className="text-xs text-slate-600">({reviewCount})</span>
      ) : null}
    </div>
  );
}
