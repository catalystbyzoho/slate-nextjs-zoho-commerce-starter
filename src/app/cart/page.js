"use client";

import Link from "next/link";
import Image from "next/image";
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useCart } from "@/components/providers/cart-provider";
import { formatCurrency, isCartItemMaxReached } from "@/lib/format";

export default function CartPage() {
  const {
    cart,
    isLoading,
    isMutating,
    error,
    updateQuantity,
    removeItem,
  } = useCart();

  return (
    <div className="storefront-container storefront-section">
      <Breadcrumb className="mb-6">
        <BreadcrumbList className="text-xs sm:text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="font-medium">Shopping Bag</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="mb-8 space-y-2 border-b border-border pb-8">
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Shopping Bag
        </h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Items and prices are synced live with Zoho Commerce.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <Skeleton className="h-28 w-full rounded-3xl" />
            <Skeleton className="h-28 w-full rounded-3xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-3xl lg:col-span-4" />
        </div>
      ) : cart.items.length === 0 ? (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBag />
            </EmptyMedia>
            <EmptyTitle>Your bag is empty</EmptyTitle>
            <EmptyDescription>
              Browse our catalogue and add items to proceed to checkout.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href="/products"
              className={buttonVariants({ className: "gap-2" })}
            >
              Start Shopping
              <ArrowRight className="size-4" />
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-4 lg:col-span-8">
            {cart.items.map((item) => {
              const productHref = item.productId
                ? `/products/${item.productId}`
                : "/products";
              const maxReached = isCartItemMaxReached(item);

              return (
                <Card
                  key={item.variantId}
                  size="sm"
                  className="shadow-(--storefront-shadow-card)"
                >
                  <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <Link
                        href={productHref}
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
                            <ShoppingBag className="size-6 opacity-40" />
                          </div>
                        )}
                      </Link>
                      <div className="space-y-1">
                        <Link
                          href={productHref}
                          className="font-semibold hover:underline"
                        >
                          {item.name}
                        </Link>
                        {item.sku && (
                          <p className="text-xs text-muted-foreground">
                            SKU: {item.sku}
                          </p>
                        )}
                        <p className="text-sm text-muted-foreground tabular-nums">
                          {formatCurrency(item.sellingPrice, cart.currency)} each
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="storefront-control-frame inline-flex items-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isMutating}
                          onClick={() =>
                            updateQuantity(item.variantId, item.quantity - 1)
                          }
                          aria-label="Decrease quantity"
                        >
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="min-w-9 text-center text-sm font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isMutating || maxReached}
                          onClick={() =>
                            updateQuantity(item.variantId, item.quantity + 1)
                          }
                          aria-label="Increase quantity"
                        >
                          <Plus className="size-3.5" />
                        </Button>
                      </div>

                      <p className="min-w-24 text-right font-semibold tabular-nums">
                        {formatCurrency(item.totalPrice, cart.currency)}
                      </p>

                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={isMutating}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => removeItem(item.variantId)}
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="lg:col-span-4">
            <Card className="storefront-surface-subtle sticky top-24 shadow-(--storefront-shadow-card)">
              <CardHeader>
                <CardTitle>Order Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground tabular-nums">
                    Items ({cart.count})
                  </span>
                  <span className="tabular-nums">
                    {cart.subTotalFormatted ||
                      formatCurrency(cart.subTotal, cart.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Shipping</span>
                  <span className="text-muted-foreground">
                    Calculated at checkout
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-semibold">
                  <span>Estimated Total</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      cart.totalPrice || cart.subTotal,
                      cart.currency
                    )}
                  </span>
                </div>
                <Link
                  href="/checkout"
                  className={buttonVariants({
                    size: "lg",
                    className: "h-10 w-full gap-2",
                  })}
                >
                  Proceed to Checkout
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/products"
                  className={buttonVariants({
                    variant: "outline",
                    className: "w-full",
                  })}
                >
                  Continue Shopping
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
