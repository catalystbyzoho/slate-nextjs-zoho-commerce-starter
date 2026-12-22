import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ProductDetailClient } from "@/components/catalog/product-detail-client";
import { ProductCard } from "@/components/catalog/product-card";
import { StorefrontError } from "@/components/shared/state-views";
import { getProductById, listCatalogProducts } from "@/lib/zoho/catalog";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { id } = await params;
  try {
    const product = await getProductById(id);
    if (!product) return { title: "Product Not Found" };
    return {
      title: product.name,
      description: product.shortDescription || product.descriptionText?.slice(0, 160) || product.name,
    };
  } catch {
    return { title: "Product Details" };
  }
}

export default async function ProductDetailPage({ params }) {
  const { id } = await params;

  let product = null;
  let relatedProducts = [];
  let loadError = null;

  try {
    product = await getProductById(id);
    if (product?.categoryId) {
      const relatedRes = await listCatalogProducts({
        categoryId: product.categoryId,
        perPage: 5,
      }).catch(() => ({ products: [] }));
      relatedProducts = (relatedRes.products || [])
        .filter((p) => p.productId !== product.productId)
        .slice(0, 4);
    }
  } catch (err) {
    loadError = err;
  }

  return (
    <div className="storefront-container py-8 lg:py-12">
      <Breadcrumb className="mb-8">
        <BreadcrumbList className="text-xs sm:text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/products" />}>
              All Products
            </BreadcrumbLink>
          </BreadcrumbItem>
          {product?.categoryId && product?.categoryName && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={<Link href={`/categories/${product.categoryId}`} />}
                >
                  {product.categoryName}
                </BreadcrumbLink>
              </BreadcrumbItem>
            </>
          )}
          {product && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="truncate font-medium">
                  {product.name}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>

      {loadError || !product ? (
        <StorefrontError
          title="Product not available"
          message={
            loadError?.message ||
            "We could not find that product in Zoho Commerce."
          }
          isConfigError={Boolean(loadError?.isConfigError)}
        />
      ) : (
        <>
          <ProductDetailClient product={product} />

          {relatedProducts.length > 0 && (
            <section className="mt-16 border-t border-border pt-14 lg:mt-24">
              <div className="mb-8 space-y-1">
                <p className="storefront-kicker">Recommended</p>
                <h2 className="storefront-heading text-2xl font-semibold">
                  You May Also Like
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
                {relatedProducts.map((item) => (
                  <ProductCard key={item.productId} product={item} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
