import Link from "next/link";
import { Separator } from "@/components/ui/separator";

export function Footer({
  storeTitle = "Zoho Commerce Store",
  storeDescription = "",
  currency = "INR",
}) {
  return (
    <footer className="storefront-surface-footer border-t border-border">
      <div className="storefront-container py-12 lg:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="space-y-3 md:col-span-6">
            <Link
              href="/"
              className="font-heading inline-flex items-center gap-2 text-base font-semibold tracking-tight"
            >
              <span className="flex size-7 items-center justify-center rounded-(--storefront-radius-badge) bg-primary text-xs font-bold text-primary-foreground">
                {storeTitle.slice(0, 1).toUpperCase()}
              </span>
              <span>{storeTitle}</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {storeDescription ||
                `Official online storefront for ${storeTitle}, backed directly by Zoho Commerce India inventory, pricing, cart, and checkout.`}
            </p>
          </div>

          <div className="space-y-3 md:col-span-3">
            <h3 className="storefront-kicker">Store</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/search"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Search Catalog
                </Link>
              </li>
              <li>
                <Link
                  href="/cart"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Shopping Bag
                </Link>
              </li>
              <li>
                <Link
                  href="/checkout"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Checkout
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col items-start justify-between gap-4 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} {storeTitle}. All rights reserved.
          </p>
          <p>
            Currency: {currency === "INR" ? "INR (₹)" : currency} &bull; Powered
            by Zoho Commerce India.
          </p>
        </div>
      </div>
    </footer>
  );
}
