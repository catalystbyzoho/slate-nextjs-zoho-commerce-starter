"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { Loader2, ShoppingBag } from "lucide-react";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PriceDisplay } from "@/components/shared/price-display";
import { StockBadge } from "@/components/shared/stock-badge";
import { useCart } from "@/components/providers/cart-provider";
import { calculateDiscountPercent } from "@/lib/format";

export function ProductCard({ product }) {
  const { addItem, isMutating } = useCart();
  const [adding, setAdding] = React.useState(false);

  if (!product) return null;

  const primaryImage = product.primaryImage || product.images?.[0]?.url || null;
  const secondaryImage = product.images?.[1]?.url || null;

  const defaultVariant =
    product.variants?.find((v) => !v.isOutOfStock) ||
    product.variants?.[0] ||
    null;
  const hasMultipleVariants = (product.variants?.length || 0) > 1;
  const canQuickAdd =
    Boolean(defaultVariant?.variantId) &&
    !product.isOutOfStock &&
    !hasMultipleVariants;

  const discount = calculateDiscountPercent(
    product.sellingPrice,
    product.labelPrice
  );

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    if (!canQuickAdd) return;
    setAdding(true);
    try {
      await addItem(defaultVariant.variantId, 1);
    } catch {
      // Error surfaced in CartDrawer / CartContext
    } finally {
      setAdding(false);
    }
  };

  return (
    <Card className="group h-full gap-0 py-0 shadow-(--storefront-shadow-card) transition-all duration-200 hover:ring-ring/60 hover:shadow-(--storefront-shadow-card-hover)">
      <Link href={`/products/${product.productId}`} className="block">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-(--storefront-surface-media)">
          {primaryImage ? (
            <>
              <Image
                src={primaryImage}
                alt={product.name}
                fill
                unoptimized
                className={
                  secondaryImage
                    ? "object-cover transition-all duration-500 group-hover:scale-105 group-hover:opacity-0"
                    : "object-cover transition-transform duration-500 group-hover:scale-105"
                }
              />
              {secondaryImage && (
                <Image
                  src={secondaryImage}
                  alt={product.name}
                  fill
                  unoptimized
                  className="object-cover opacity-0 transition-all duration-500 group-hover:scale-105 group-hover:opacity-100"
                />
              )}
            </>
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ShoppingBag className="size-8 opacity-40" />
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            <StockBadge
              isOutOfStock={product.isOutOfStock}
              stockAvailable={product.stockAvailable}
              isOnSale={discount > 0}
              overlay={true}
            />
          </div>

          {hasMultipleVariants && (
            <Badge
              variant="secondary"
              className="absolute right-3 bottom-3 bg-background/90 backdrop-blur-xs"
            >
              {product.variants.length} options
            </Badge>
          )}
        </div>
      </Link>

      <CardContent className="flex flex-1 flex-col justify-between gap-3 px-(--card-spacing) py-(--card-spacing)">
        <div className="space-y-1.5">
          {product.categoryName && (
            <p className="storefront-kicker line-clamp-1">
              {product.categoryName}
            </p>
          )}
          <Link href={`/products/${product.productId}`} className="block">
            <CardTitle className="line-clamp-2 text-sm leading-snug transition-colors group-hover:text-primary group-hover:underline group-hover:underline-offset-4">
              {product.name}
            </CardTitle>
          </Link>
        </div>

        <div className="space-y-3 pt-1">
          <PriceDisplay
            sellingPrice={product.sellingPrice}
            labelPrice={product.labelPrice}
            currency={product.currency}
            size="sm"
          />

          {canQuickAdd ? (
            <Button
              size="sm"
              variant="outline"
              disabled={adding || isMutating}
              onClick={handleQuickAdd}
              className="w-full gap-1.5"
            >
              {adding ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ShoppingBag className="size-3.5" />
              )}
              {adding ? "Adding..." : "Add to Bag"}
            </Button>
          ) : (
            <Link
              href={`/products/${product.productId}`}
              className={buttonVariants({
                size: "sm",
                variant: "outline",
                className: "w-full",
              })}
            >
              {product.isOutOfStock ? "View Details" : "Select Option"}
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
