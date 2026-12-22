import { Badge } from "@/components/ui/badge";

export function StockBadge({
  isOutOfStock,
  stockAvailable,
  isOnSale = false,
  overlay = false,
}) {
  if (isOutOfStock) {
    return (
      <Badge
        variant={overlay ? "secondary" : "destructive"}
        className={overlay ? "bg-background/90 backdrop-blur-xs" : "font-medium"}
      >
        Sold out
      </Badge>
    );
  }

  if (
    typeof stockAvailable === "number" &&
    stockAvailable > 0 &&
    stockAvailable <= 5
  ) {
    return (
      <Badge
        variant="secondary"
        className="bg-background/90 font-medium backdrop-blur-xs"
      >
        Only {stockAvailable} left
      </Badge>
    );
  }

  if (isOnSale) {
    return <Badge>Sale</Badge>;
  }

  if (overlay) {
    return null;
  }

  return (
    <Badge variant="secondary" className="font-medium">
      In stock
    </Badge>
  );
}
