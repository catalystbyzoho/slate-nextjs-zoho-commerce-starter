import { Layers } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CollectionCard } from "@/components/catalog/collection-card";
import { StorefrontError } from "@/components/shared/state-views";
import { listCategories } from "@/lib/zoho/catalog";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Categories",
  description: "Explore catalog categories.",
};

export default async function CollectionsIndexPage() {
  let categories = [];
  let loadError = null;

  try {
    categories = await listCategories();
  } catch (err) {
    loadError = err;
  }

  return (
    <div className="storefront-container storefront-section space-y-12">
      <div className="space-y-2 border-b border-border pb-8">
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Store Categories
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Explore catalog categories synced directly from Zoho Commerce.
        </p>
      </div>

      {loadError ? (
        <StorefrontError
          message={loadError.message}
          isConfigError={Boolean(loadError.isConfigError)}
        />
      ) : (
        <section className="space-y-6">
          <div className="space-y-1">
            <p className="storefront-kicker">Catalogue</p>
            <h2 className="storefront-heading text-2xl font-semibold">
              All Store Categories
            </h2>
          </div>

          {categories.length === 0 ? (
            <Empty className="border py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Layers />
                </EmptyMedia>
                <EmptyTitle>No categories available</EmptyTitle>
                <EmptyDescription>
                  Categories from Zoho Commerce will appear here once
                  configured.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <CollectionCard
                  key={cat.categoryId}
                  href={`/categories/${cat.categoryId}`}
                  title={cat.name}
                  description={cat.description}
                  itemCount={
                    typeof cat.productCount === "number"
                      ? cat.productCount
                      : null
                  }
                  kicker="Category"
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
