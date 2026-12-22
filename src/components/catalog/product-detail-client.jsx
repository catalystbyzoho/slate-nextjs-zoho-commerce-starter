"use client";

import * as React from "react";
import {
  Check,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { ProductGallery } from "@/components/catalog/product-gallery";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { PriceDisplay } from "@/components/shared/price-display";
import { StockBadge } from "@/components/shared/stock-badge";
import { useCart } from "@/components/providers/cart-provider";
import { calculateDiscountPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ProductDetailClient({ product }) {
  const { addItem, isMutating } = useCart();

  const variants = React.useMemo(
    () => product.variants || [],
    [product.variants]
  );
  const initialVariant =
    variants.find((v) => !v.isOutOfStock) || variants[0] || null;

  const [selectedVariantId, setSelectedVariantId] = React.useState(
    initialVariant?.variantId || ""
  );
  const [quantity, setQuantity] = React.useState(1);
  const [manualImage, setManualImage] = React.useState(null);
  const [feedbackError, setFeedbackError] = React.useState(null);

  const selectedVariant =
    variants.find((v) => v.variantId === selectedVariantId) || initialVariant;

  const allImages = React.useMemo(() => {
    const merged = [
      ...(selectedVariant?.images || []),
      ...(product.images || []),
    ];
    const seen = new Set();
    return merged.filter((img) => {
      if (!img?.url) return false;
      const dedupeKey = img.id ? `id:${img.id}` : img.url;
      if (seen.has(dedupeKey) || seen.has(img.url)) return false;
      seen.add(dedupeKey);
      seen.add(img.url);
      return true;
    });
  }, [product.images, selectedVariant]);

  const activeImage =
    manualImage ||
    selectedVariant?.images?.[0]?.url ||
    product.primaryImage ||
    allImages[0]?.url ||
    null;

  const optionGroups = React.useMemo(() => {
    const groups = new Map();
    for (const v of variants) {
      for (const opt of v.options || []) {
        if (!opt.name || !opt.value) continue;
        if (!groups.has(opt.name)) groups.set(opt.name, new Map());
        const valueMap = groups.get(opt.name);
        if (!valueMap.has(opt.value)) {
          valueMap.set(opt.value, {
            value: opt.value,
            colorCode: opt.colorCode,
            variantId: v.variantId,
            isOutOfStock: v.isOutOfStock,
          });
        }
      }
    }
    return Array.from(groups.entries()).map(([name, valuesMap]) => ({
      name,
      values: Array.from(valuesMap.values()),
    }));
  }, [variants]);

  const effectivePrice =
    selectedVariant?.sellingPrice ?? product.sellingPrice ?? 0;
  const effectiveLabelPrice =
    selectedVariant?.labelPrice ?? product.labelPrice ?? 0;
  const effectiveStock =
    selectedVariant?.stockAvailable ?? product.stockAvailable;
  const effectiveOutOfStock = selectedVariant
    ? selectedVariant.isOutOfStock
    : product.isOutOfStock;

  const isOnSale =
    calculateDiscountPercent(effectivePrice, effectiveLabelPrice) > 0;

  const maxOrderQty =
    typeof effectiveStock === "number" && effectiveStock > 0
      ? Math.min(99, effectiveStock)
      : 99;

  const handleOptionSelect = (optionName, optionValue) => {
    const currentSelectedOptions = new Map(
      (selectedVariant?.options || []).map((o) => [o.name, o.value])
    );
    currentSelectedOptions.set(optionName, optionValue);

    const exactMatch = variants.find((v) =>
      (v.options || []).every(
        (o) => currentSelectedOptions.get(o.name) === o.value
      )
    );

    const fallbackMatch = variants.find((v) =>
      (v.options || []).some(
        (o) => o.name === optionName && o.value === optionValue
      )
    );

    const target = exactMatch || fallbackMatch;
    if (target) {
      setSelectedVariantId(target.variantId);
      setManualImage(null);
      setQuantity(1);
      setFeedbackError(null);
    }
  };

  const isOptionValueAvailable = (optionName, optionValue) => {
    const currentSelectedOptions = new Map(
      (selectedVariant?.options || []).map((o) => [o.name, o.value])
    );
    currentSelectedOptions.set(optionName, optionValue);

    const exactMatch = variants.find((v) =>
      (v.options || []).every(
        (o) => currentSelectedOptions.get(o.name) === o.value
      )
    );
    if (exactMatch) return !exactMatch.isOutOfStock;

    return variants.some(
      (v) =>
        !v.isOutOfStock &&
        (v.options || []).some(
          (o) => o.name === optionName && o.value === optionValue
        )
    );
  };

  const handleAddToCart = async () => {
    if (!selectedVariant?.variantId || effectiveOutOfStock) return;
    setFeedbackError(null);
    const res = await addItem(selectedVariant.variantId, quantity);
    if (res && !res.ok) {
      setFeedbackError(res.error || "Could not add item to bag.");
    }
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
      <div className="lg:col-span-7">
        <ProductGallery
          images={allImages}
          title={product.name}
          activeImageUrl={activeImage}
          onSelectImage={setManualImage}
        />
      </div>

      <div className="lg:col-span-5">
        <div className="sticky top-24 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {product.categoryName && (
                <Badge variant="secondary">{product.categoryName}</Badge>
              )}
              <StockBadge
                isOutOfStock={effectiveOutOfStock}
                stockAvailable={effectiveStock}
                isOnSale={isOnSale}
              />
              {!effectiveOutOfStock && isOnSale && <Badge>Sale</Badge>}
            </div>

            <h1 className="storefront-heading text-2xl font-semibold sm:text-3xl">
              {product.name}
            </h1>

            <PriceDisplay
              sellingPrice={effectivePrice}
              labelPrice={effectiveLabelPrice}
              currency={product.currency}
              size="lg"
            />

            {selectedVariant?.sku && (
              <p className="text-xs text-muted-foreground">
                SKU: <span className="font-mono">{selectedVariant.sku}</span>
              </p>
            )}
          </div>

          {product.shortDescription && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {product.shortDescription}
            </p>
          )}

          <Separator />

          {/* Variant Option Groups */}
          {optionGroups.length > 0 ? (
            <div className="space-y-5">
              {optionGroups.map((group) => {
                const selectedVal = selectedVariant?.options?.find(
                  (o) => o.name === group.name
                )?.value;
                return (
                  <div key={group.name} className="space-y-2.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{group.name}</span>
                      {selectedVal && (
                        <span className="text-muted-foreground">
                          {selectedVal}
                        </span>
                      )}
                    </div>
                    <ToggleGroup
                      variant="outline"
                      spacing={2}
                      value={selectedVal ? [selectedVal] : []}
                      onValueChange={(nextValues) => {
                        const next = nextValues[0];
                        if (next) {
                          handleOptionSelect(group.name, next);
                        }
                      }}
                      className="w-full flex-wrap"
                    >
                      {group.values.map((val) => {
                        const isSelected = selectedVal === val.value;
                        const valueAvailable = isOptionValueAvailable(
                          group.name,
                          val.value
                        );
                        return (
                          <ToggleGroupItem
                            key={val.value}
                            value={val.value}
                            className={cn(
                              "h-9 gap-2 px-3.5 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90",
                              !valueAvailable &&
                                !isSelected &&
                                "opacity-50 line-through"
                            )}
                          >
                            {val.colorCode ? (
                              <span
                                className="size-3 rounded-full border border-border"
                                style={{ backgroundColor: val.colorCode }}
                              />
                            ) : (
                              isSelected && <Check className="size-3.5" />
                            )}
                            {val.value}
                          </ToggleGroupItem>
                        );
                      })}
                    </ToggleGroup>
                  </div>
                );
              })}
            </div>
          ) : variants.length > 1 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Variant</span>
                {selectedVariant?.name && (
                  <span className="text-muted-foreground">
                    {selectedVariant.name}
                  </span>
                )}
              </div>
              <ToggleGroup
                variant="outline"
                spacing={2}
                value={
                  selectedVariant?.variantId ? [selectedVariant.variantId] : []
                }
                onValueChange={(nextValues) => {
                  const nextId = nextValues[0];
                  if (nextId) {
                    setSelectedVariantId(nextId);
                    setManualImage(null);
                    setQuantity(1);
                    setFeedbackError(null);
                  }
                }}
                className="w-full flex-wrap"
              >
                {variants.map((v, index) => {
                  const isSelected =
                    selectedVariant?.variantId === v.variantId;
                  return (
                    <ToggleGroupItem
                      key={v.variantId}
                      value={v.variantId}
                      className={cn(
                        "h-9 gap-2 px-3.5 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90",
                        v.isOutOfStock && !isSelected && "opacity-50 line-through"
                      )}
                    >
                      {isSelected && <Check className="size-3.5" />}
                      {v.name || v.sku || `Option ${index + 1}`}
                    </ToggleGroupItem>
                  );
                })}
              </ToggleGroup>
            </div>
          ) : null}

          {/* Quantity + Add to Bag */}
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="storefront-control-frame inline-flex h-10 items-center justify-between px-1 sm:w-32">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={quantity <= 1 || effectiveOutOfStock || isMutating}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  <Minus className="size-3.5" />
                </Button>
                <span className="text-sm font-medium tabular-nums">
                  {quantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={
                    quantity >= maxOrderQty || effectiveOutOfStock || isMutating
                  }
                  onClick={() =>
                    setQuantity((q) => Math.min(maxOrderQty, q + 1))
                  }
                  aria-label="Increase quantity"
                >
                  <Plus className="size-3.5" />
                </Button>
              </div>

              <Button
                type="button"
                size="lg"
                className="h-10 flex-1 gap-2"
                disabled={
                  !selectedVariant?.variantId ||
                  effectiveOutOfStock ||
                  isMutating
                }
                onClick={handleAddToCart}
              >
                {isMutating ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Adding to Bag...
                  </>
                ) : effectiveOutOfStock ? (
                  "Sold Out"
                ) : (
                  <>
                    <ShoppingBag className="size-4" />
                    Add to Bag
                  </>
                )}
              </Button>
            </div>

            {feedbackError && (
              <p className="text-xs text-destructive">{feedbackError}</p>
            )}
          </div>

          <Card size="sm" className="storefront-surface-subtle shadow-none">
            <CardContent className="grid grid-cols-1 gap-3 text-xs text-muted-foreground sm:grid-cols-2">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="size-4 shrink-0 text-foreground" />
                <span>Live Zoho Commerce inventory</span>
              </div>
              <div className="flex items-center gap-2.5">
                <RefreshCw className="size-4 shrink-0 text-foreground" />
                <span>
                  {product.isReturnable || selectedVariant?.isReturnable
                    ? "Eligible for returns"
                    : "Standard store policy"}
                </span>
              </div>
            </CardContent>
          </Card>

          <Accordion defaultValue={["description"]}>
            <AccordionItem value="description">
              <AccordionTrigger>Product Description</AccordionTrigger>
              <AccordionContent>
                <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                  {product.descriptionText ||
                    product.shortDescription ||
                    "No detailed description provided for this item."}
                </p>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="availability">
              <AccordionTrigger>Availability &amp; Fulfillment</AccordionTrigger>
              <AccordionContent>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {effectiveOutOfStock
                    ? "This variant is currently unavailable in Zoho Commerce inventory."
                    : typeof effectiveStock === "number"
                    ? `${effectiveStock} unit(s) currently available in Zoho Commerce inventory.`
                    : "Available for immediate order through Zoho Commerce."}
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
    </div>
  );
}
