import { formatPaise } from "@petshelf/shared-types";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface PriceDisplayProps {
  pricePaise: number;
  mrpPaise?: number;
  className?: string;
}

export function PriceDisplay({ pricePaise, mrpPaise, className }: PriceDisplayProps) {
  const hasDiscount = mrpPaise !== undefined && mrpPaise > pricePaise;
  const discountPercent = hasDiscount ? Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100) : 0;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="text-base font-bold text-slate-900">{formatPaise(pricePaise)}</span>
      {hasDiscount ? (
        <>
          <span className="text-xs text-slate-500 line-through">{formatPaise(mrpPaise)}</span>
          {discountPercent > 0 ? (
            <Badge variant="success" size="sm">
              {discountPercent}% OFF
            </Badge>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
