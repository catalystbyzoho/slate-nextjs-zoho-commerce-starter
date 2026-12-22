import { Badge } from "@/components/ui/badge";
import { calculateDiscountPercent, formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PriceDisplay({
  sellingPrice,
  labelPrice = 0,
  currency = "INR",
  size = "md",
  className,
}) {
  const discount = calculateDiscountPercent(sellingPrice, labelPrice);

  return (
    <div className={cn("flex flex-wrap items-baseline gap-2", className)}>
      <span
        className={cn(
          "font-semibold tracking-tight text-foreground tabular-nums",
          size === "lg" ? "text-xl sm:text-2xl" : size === "sm" ? "text-sm" : "text-base"
        )}
      >
        {formatCurrency(sellingPrice, currency)}
      </span>
      {discount > 0 && (
        <>
          <span className="text-xs text-muted-foreground line-through tabular-nums sm:text-sm">
            {formatCurrency(labelPrice, currency)}
          </span>
          {size === "lg" && (
            <Badge variant="secondary" className="text-[11px] font-medium">
              {discount}% off
            </Badge>
          )}
        </>
      )}
    </div>
  );
}
