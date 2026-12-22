import { Suspense } from "react";
import Link from "next/link";
import { Package, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProductGrid } from "@/components/catalog/product-grid";
import { ProductFilters } from "@/components/catalog/product-filters";
import {
  EmptyState,
  ProductGridSkeleton,
  StorefrontError,
} from "@/components/shared/state-views";
import { listCatalogProducts, listCategories } from "@/lib/zoho/catalog";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Search",
  description: "Search products across the Zoho Commerce catalogue.",
};

export default async function SearchPage({ searchParams }) {
  const params = await searchParams;
  const q = (params?.q || "").trim();
  const categoryId = params?.categoryId || "";
  const sort = params?.sort || "featured";
  const inStockOnly = params?.inStockOnly === "true";
  const minPrice = params?.minPrice || null;
  const maxPrice = params?.maxPrice || null;

  let categories = [];
  let products = [];
  let loadError = null;

  try {
    const [cats, prodRes] = await Promise.all([
      listCategories().catch(() => []),
      q
        ? listCatalogProducts({
            search: q,
            categoryId,
            sort,
            inStockOnly,
            minPrice,
            maxPrice,
            perPage: 48,
          })
        : Promise.resolve({ products: [] }),
    ]);
    categories = cats;
    products = prodRes.products || [];
  } catch (err) {
    loadError = err;
  }

  return (
    <div className="storefront-container storefront-section">
      <div className="mb-8 flex flex-col gap-6 border-b border-border pb-8">
        <div className="space-y-2">
          <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
            {q ? `Search: "${q}"` : "Search Catalogue"}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Find products by name, SKU, or keyword directly from Zoho Commerce.
          </p>
        </div>

        <form
          action="/search"
          method="GET"
          className="flex w-full max-w-md items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search products, SKUs, or keywords..."
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {q && (
            <Link
              href="/search"
              aria-label="Clear search"
              className={buttonVariants({ variant: "ghost", size: "icon" })}
            >
              <X className="size-4" />
            </Link>
          )}
        </form>

        {q && (
          <Suspense fallback={<ProductGridSkeleton count={4} />}>
            <ProductFilters categories={categories} basePath="/search" />
          </Suspense>
        )}
      </div>

      {!q ? (
        <EmptyState
          icon={<Search />}
          title="Enter a search term"
          description="Type a product name, keyword, or SKU above to query Zoho Commerce."
          actionHref="/products"
          actionLabel="Browse All Products"
        />
      ) : loadError ? (
        <StorefrontError
          message={loadError.message}
          isConfigError={Boolean(loadError.isConfigError)}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title="No matching products found"
          description={`No results matched "${q}". Try adjusting your search keywords or clearing active filters.`}
          actionHref="/products"
          actionLabel="Browse All Products"
        />
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-muted-foreground tabular-nums">
            Found {products.length}{" "}
            {products.length === 1 ? "product" : "products"} for &ldquo;{q}
            &rdquo;
          </p>
          <ProductGrid products={products} />
        </div>
      )}
    </div>
  );
}
