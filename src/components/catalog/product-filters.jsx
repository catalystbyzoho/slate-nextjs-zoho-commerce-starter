"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name_asc", label: "Title: A–Z" },
];

export function ProductFilters({
  categories = [],
  basePath = "/products",
  hideCategorySelect = false,
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const currentSort = searchParams.get("sort") || "featured";
  const currentCategory = searchParams.get("categoryId") || "all";
  const currentInStock = searchParams.get("inStockOnly") === "true";
  const urlMinPrice = searchParams.get("minPrice") || "";
  const urlMaxPrice = searchParams.get("maxPrice") || "";
  const [minPrice, setMinPrice] = React.useState(urlMinPrice);
  const [maxPrice, setMaxPrice] = React.useState(urlMaxPrice);

  const [prevUrlPrices, setPrevUrlPrices] = React.useState({
    min: urlMinPrice,
    max: urlMaxPrice,
  });
  if (prevUrlPrices.min !== urlMinPrice || prevUrlPrices.max !== urlMaxPrice) {
    setPrevUrlPrices({ min: urlMinPrice, max: urlMaxPrice });
    setMinPrice(urlMinPrice);
    setMaxPrice(urlMaxPrice);
  }

  const pushParams = React.useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("page");
      for (const [key, val] of Object.entries(updates)) {
        if (
          val === null ||
          val === undefined ||
          val === "" ||
          val === "all" ||
          val === false
        ) {
          next.delete(key);
        } else {
          next.set(key, String(val));
        }
      }
      const query = next.toString();
      router.push(query ? `${basePath}?${query}` : basePath);
    },
    [basePath, router, searchParams]
  );

  const handlePriceApply = (e) => {
    e.preventDefault();
    const parsedMin = minPrice !== "" ? Math.max(0, Number(minPrice)) : null;
    const parsedMax = maxPrice !== "" ? Math.max(0, Number(maxPrice)) : null;
    const validMin = parsedMin !== null && Number.isFinite(parsedMin) ? parsedMin : null;
    const validMax = parsedMax !== null && Number.isFinite(parsedMax) ? parsedMax : null;

    if (validMin !== null && validMax !== null && validMin > validMax) {
      setMinPrice(String(validMax));
      setMaxPrice(String(validMin));
      pushParams({ minPrice: validMax, maxPrice: validMin });
      return;
    }

    pushParams({
      minPrice: validMin !== null ? validMin : "",
      maxPrice: validMax !== null ? validMax : "",
    });
  };

  const handleReset = () => {
    setMinPrice("");
    setMaxPrice("");
    const next = new URLSearchParams();
    const q = searchParams.get("q");
    if (q) next.set("q", q);
    const query = next.toString();
    router.push(query ? `${basePath}?${query}` : basePath);
  };

  const hasActiveFilters =
    currentSort !== "featured" ||
    currentCategory !== "all" ||
    currentInStock ||
    Boolean(searchParams.get("minPrice")) ||
    Boolean(searchParams.get("maxPrice"));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!hideCategorySelect && categories.length > 0 && (
          <Select
            value={currentCategory}
            onValueChange={(val) => pushParams({ categoryId: val })}
          >
            <SelectTrigger aria-label="Filter by category" className="min-w-44">
              <SelectValue>
                {(value) =>
                  value === "all"
                    ? "All Categories"
                    : categories.find((c) => c.categoryId === value)?.name ??
                      "All Categories"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="all">All Categories</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.categoryId} value={cat.categoryId}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button
          type="button"
          variant={currentInStock ? "default" : "outline"}
          size="default"
          onClick={() => pushParams({ inStockOnly: !currentInStock })}
        >
          In Stock Only
        </Button>

        <form
          onSubmit={handlePriceApply}
          className="flex flex-wrap items-center gap-1.5"
        >
          <Input
            id="min-price"
            type="number"
            min="0"
            placeholder="Min ₹"
            aria-label="Minimum price"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            className="w-24"
          />
          <span className="text-xs text-muted-foreground">–</span>
          <Input
            id="max-price"
            type="number"
            min="0"
            placeholder="Max ₹"
            aria-label="Maximum price"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="w-24"
          />
          <Button type="submit" variant="secondary">
            Apply
          </Button>

          {hasActiveFilters && (
            <Button type="button" variant="ghost" onClick={handleReset}>
              <X className="size-4" />
              Reset
            </Button>
          )}
        </form>
      </div>

      <div className="inline-flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Sort by</span>
        <Select
          value={currentSort}
          onValueChange={(val) => pushParams({ sort: val })}
        >
          <SelectTrigger aria-label="Sort products" className="min-w-44">
            <SelectValue>
              {(value) =>
                SORT_OPTIONS.find((opt) => opt.value === value)?.label ?? "Sort"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
