import { Package } from "lucide-react";
import { ProductGrid } from "@/components/catalog/product-grid";
import { EmptyState, StorefrontError } from "@/components/shared/state-views";
import { getServerEnv } from "@/lib/env";
import { getStoreMeta, listCatalogProducts } from "@/lib/zoho/catalog";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { currency } = getServerEnv();
  let products = [];
  let storeName = "Zoho Commerce Store";
  let storeDescription = "";
  let loadError = null;

  try {
    const [productsRes, metaRes] = await Promise.all([
      listCatalogProducts({ perPage: 100, sort: "featured" }),
      getStoreMeta().catch(() => null),
    ]);
    products = productsRes.products || [];
    if (metaRes?.meta?.general?.storeName) {
      storeName = metaRes.meta.general.storeName;
    }
    if (metaRes?.meta?.general?.description) {
      storeDescription = metaRes.meta.general.description;
    }
  } catch (err) {
    loadError = err;
  }

  return (
    <div className="flex flex-col">
      {/* Store Hero */}
      <section className="storefront-surface-hero storefront-section border-b border-border">
        <div className="storefront-container">
          <div className="max-w-3xl space-y-5">
            <p className="storefront-kicker">
              Live Storefront &bull;{" "}
              {currency === "INR" ? "INR (₹)" : currency}
            </p>
            <h1 className="storefront-heading text-4xl font-semibold sm:text-5xl">
              {storeName}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              {storeDescription ||
                `Browse products published directly from ${storeName} with live Zoho Commerce availability, pricing, and checkout.`}
            </p>
          </div>
        </div>
      </section>

      {/* Store Products */}
      <section className="storefront-container storefront-section">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <h2 className="storefront-heading text-2xl font-semibold sm:text-3xl">
              Products
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing all published products from {storeName} with real-time
              stock.
            </p>
          </div>
          {products.length > 0 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {products.length}{" "}
              {products.length === 1 ? "product" : "products"}
            </p>
          )}
        </div>

        {loadError ? (
          <StorefrontError
            message={loadError.message}
            isConfigError={Boolean(loadError.isConfigError)}
          />
        ) : products.length > 0 ? (
          <ProductGrid products={products} />
        ) : (
          <EmptyState
            icon={<Package />}
            title="No published products yet"
            description="No active storefront products were returned from Zoho Commerce yet."
            actionHref=""
          />
        )}
      </section>
    </div>
  );
}
