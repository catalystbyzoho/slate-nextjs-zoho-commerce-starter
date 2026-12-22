import Link from "next/link";
import { Package } from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ProductGrid } from "@/components/catalog/product-grid";
import { EmptyState, StorefrontError } from "@/components/shared/state-views";
import { getCollectionById } from "@/lib/zoho/catalog";

export const dynamic = "force-dynamic";

export default async function CollectionDetailPage({ params }) {
  const { id } = await params;

  let collectionData = null;
  let loadError = null;

  try {
    collectionData = await getCollectionById(id);
  } catch (err) {
    loadError = err;
  }

  const collection = collectionData?.collection;
  const products = collectionData?.products || [];

  return (
    <div className="storefront-container py-8 lg:py-12">
      <Breadcrumb className="mb-6">
        <BreadcrumbList className="text-xs sm:text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/collections" />}>
              Collections
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="truncate font-medium">
              {collection?.name || id}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {loadError ? (
        <StorefrontError
          message={loadError.message}
          isConfigError={Boolean(loadError.isConfigError)}
        />
      ) : (
        <>
          <Card className="storefront-surface-hero mb-10 gap-0 py-0 shadow-(--storefront-shadow-card)">
            <div className="space-y-3 p-6 sm:p-8 lg:p-10">
              <p className="storefront-kicker">Collection</p>
              <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
                {collection?.name || "Collection"}
              </h1>
              {collection?.description && (
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {collection.description}
                </p>
              )}
            </div>
          </Card>

          <div className="mb-6 flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground tabular-nums">
              Showing {products.length}{" "}
              {products.length === 1 ? "product" : "products"}
            </p>
          </div>

          {products.length === 0 ? (
            <EmptyState
              icon={<Package />}
              title="No products in this collection"
              description="This Zoho Commerce collection does not currently contain published items."
              actionHref="/collections"
              actionLabel="Back to Collections"
            />
          ) : (
            <ProductGrid products={products} />
          )}
        </>
      )}
    </div>
  );
}
