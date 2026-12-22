"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Search, ShoppingBag } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useCart } from "@/components/providers/cart-provider";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils";

export function Header({ storeTitle = "Zoho Commerce Store" }) {
  const pathname = usePathname();
  const router = useRouter();
  const { cart, setDrawerOpen } = useCart();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchValue, setSearchValue] = React.useState("");

  const navLinks = [{ href: "/", label: "Home" }];

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchValue.trim();
    setSearchOpen(false);
    setMobileOpen(false);
    if (!q) {
      router.push("/");
      return;
    }
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <header className="storefront-surface-header sticky top-0 z-40 w-full border-b border-border backdrop-blur-md">
      <div className="storefront-container flex h-16 items-center justify-between gap-4">
        {/* Left: Mobile menu + Brand */}
        <div className="flex items-center gap-3">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Open navigation menu"
                />
              }
            >
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="left" className="w-80 p-0">
              <SheetHeader className="border-b px-6 py-4 text-left">
                <SheetTitle className="text-base font-semibold tracking-tight">
                  {storeTitle}
                </SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-6 p-6">
                <form onSubmit={handleSearch} className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    placeholder="Search products..."
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    className="pl-9"
                  />
                </form>

                <nav className="flex flex-col gap-1">
                  {navLinks.map((item) => {
                    const isActive =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname?.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          buttonVariants({
                            variant: isActive ? "secondary" : "ghost",
                            className: "w-full justify-start",
                          })
                        )}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>

                <Separator />

                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-between"
                    onClick={() => {
                      setMobileOpen(false);
                      setDrawerOpen(true);
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <ShoppingBag className="size-4" />
                      Shopping Bag
                    </span>
                    <Badge variant="secondary" className="tabular-nums">
                      {cart.count}
                    </Badge>
                  </Button>
                  <Link
                    href="/cart"
                    onClick={() => setMobileOpen(false)}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "w-full justify-center",
                    })}
                  >
                    View Full Cart
                  </Link>
                </div>
              </div>
            </SheetContent>
          </Sheet>

          <Link
            href="/"
            className="font-heading flex items-center gap-2 text-base font-semibold tracking-tight text-foreground transition-opacity hover:opacity-80"
          >
            <span className="flex size-7 items-center justify-center rounded-(--storefront-radius-badge) bg-primary text-xs font-bold text-primary-foreground">
              {storeTitle.slice(0, 1).toUpperCase()}
            </span>
            <span className="max-w-[180px] truncate sm:max-w-none">
              {storeTitle}
            </span>
          </Link>
        </div>

        {/* Center: Desktop Nav */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-1 lg:flex"
        >
          {navLinks.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={buttonVariants({
                  variant: isActive ? "secondary" : "ghost",
                  size: "sm",
                })}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Search Dialog + Account + Bag Trigger */}
        <div className="flex items-center gap-2">
          <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
            <DialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Search catalog"
                />
              }
            >
              <Search className="size-4" />
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Search Store</DialogTitle>
                <DialogDescription>
                  Find products by title, SKU, or keyword.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSearch} className="flex gap-2">
                <Input
                  type="search"
                  autoFocus
                  placeholder="Search products..."
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                />
                <Button type="submit">Search</Button>
              </form>
            </DialogContent>
          </Dialog>

          <ThemeToggle />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDrawerOpen(true)}
            className="gap-2 px-3"
            aria-label={`Open shopping bag (${cart.count} items)`}
          >
            <ShoppingBag className="size-4" />
            <span className="hidden sm:inline">Bag</span>
            <Badge
              variant={cart.count > 0 ? "default" : "secondary"}
              className="h-5 min-w-5 px-1.5 tabular-nums"
            >
              {cart.count}
            </Badge>
          </Button>
        </div>
      </div>
    </header>
  );
}
