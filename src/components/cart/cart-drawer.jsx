"use client";

import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useCart } from "@/components/providers/cart-provider";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatCurrency, isCartItemMaxReached } from "@/lib/format";

export function CartDrawer() {
  const {
    cart,
    isMutating,
    error,
    setError,
    drawerOpen,
    setDrawerOpen,
    updateQuantity,
    removeItem,
  } = useCart();

  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
      >
        <SheetHeader className="storefront-surface-subtle border-b px-6 py-4">
          <div className="flex items-center gap-2.5">
            <SheetTitle className="text-base font-semibold">
              Shopping Bag
            </SheetTitle>
            <Badge variant="secondary" className="tabular-nums">
              {cart.count}
            </Badge>
          </div>
          <SheetDescription>
            Review your items and proceed to Zoho Commerce checkout.
          </SheetDescription>
        </SheetHeader>

        {error && (
          <div className="px-6 pt-4">
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{error}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setError(null)}
                >
                  Dismiss
                </Button>
              </AlertAction>
            </Alert>
          </div>
        )}

        {cart.items.length === 0 ? (
          <Empty className="px-6 py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon" className="size-12">
                <ShoppingBag className="size-5" />
              </EmptyMedia>
              <EmptyTitle className="text-base">Your bag is empty</EmptyTitle>
              <EmptyDescription>
                Explore our product catalogue to find something you love.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link
                href="/products"
                onClick={() => setDrawerOpen(false)}
                className={buttonVariants({ className: "mt-2" })}
              >
                Browse Products
                <ArrowRight className="size-4" />
              </Link>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <ScrollArea className="min-h-0 flex-1">
              <div className="px-6 py-4">
                <ul className="divide-y divide-border">
                  {cart.items.map((item) => {
                    const productHref = item.productId
                      ? `/products/${item.productId}`
                      : "/products";
                    const maxReached = isCartItemMaxReached(item);

                    return (
                      <li
                        key={item.variantId}
                        className="flex gap-4 py-4 first:pt-0 last:pb-0"
                      >
                        <Link
                          href={productHref}
                          onClick={() => setDrawerOpen(false)}
                          className="relative size-20 shrink-0 overflow-hidden rounded-(--storefront-radius-control) border border-border bg-(--storefront-surface-media)"
                        >
                          {item.imageUrl ? (
                            <Image
                              src={item.imageUrl}
                              alt={item.name}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-muted-foreground">
                              <ShoppingBag className="size-5" />
                            </div>
                          )}
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={productHref}
                                onClick={() => setDrawerOpen(false)}
                                className="line-clamp-1 text-sm font-medium hover:underline"
                              >
                                {item.name}
                              </Link>
                              {item.sku && (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  SKU: {item.sku}
                                </p>
                              )}
                            </div>
                            <p className="shrink-0 text-sm font-medium tabular-nums">
                              {formatCurrency(item.totalPrice, cart.currency)}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between">
                            <div className="storefront-control-frame inline-flex items-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={isMutating}
                                aria-label="Decrease quantity"
                                onClick={() =>
                                  updateQuantity(
                                    item.variantId,
                                    item.quantity - 1
                                  )
                                }
                              >
                                <Minus className="size-3" />
                              </Button>
                              <span className="min-w-8 text-center text-xs font-medium tabular-nums">
                                {item.quantity}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={isMutating || maxReached}
                                aria-label="Increase quantity"
                                onClick={() =>
                                  updateQuantity(
                                    item.variantId,
                                    item.quantity + 1
                                  )
                                }
                              >
                                <Plus className="size-3" />
                              </Button>
                            </div>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={isMutating}
                              aria-label={`Remove ${item.name}`}
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => removeItem(item.variantId)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </ScrollArea>

            <SheetFooter className="storefront-surface-subtle border-t px-6 py-5">
              <div className="w-full space-y-4">
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="text-base font-semibold tabular-nums">
                      {cart.subTotalFormatted ||
                        formatCurrency(cart.subTotal, cart.currency)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Shipping, taxes, and discount codes are calculated at
                    checkout.
                  </p>
                </div>

                <Separator />

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/cart"
                    onClick={() => setDrawerOpen(false)}
                    className={buttonVariants({
                      variant: "outline",
                      size: "lg",
                      className: "h-10 w-full",
                    })}
                  >
                    View Bag
                  </Link>
                  <Link
                    href="/checkout"
                    onClick={() => setDrawerOpen(false)}
                    className={buttonVariants({
                      size: "lg",
                      className: "h-10 w-full gap-2",
                    })}
                  >
                    Checkout
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
