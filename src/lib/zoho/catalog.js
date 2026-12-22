import { getConfigStatus, getServerEnv } from "@/lib/env";
import {
  resolveCdnAssetBase,
  resolveStoreDomain,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import {
  normalizeCategory,
  normalizeProduct,
  normalizeVariant,
} from "@/lib/zoho/normalize";

async function getOptionalStoreDomain() {
  try {
    return await resolveStoreDomain();
  } catch {
    return "";
  }
}

/**
 * Fetches storefront metadata (currency, settings, portal settings) from Storefront API.
 */
export async function getStoreMeta() {
  const { data, storeDomain } = await zohoStorefrontFetch(
    "/storefront/api/v1/store-meta"
  );
  return {
    storeDomain,
    meta: data?.payload || data || {},
  };
}

/**
 * Lists store categories via Zoho Admin API (`/store/api/v1/categories`).
 */
export async function listCategories() {
  const data = await zohoAdminFetch("/store/api/v1/categories?per_page=200");
  const rawCategories = data?.categories || data?.data || [];
  return rawCategories
    .map(normalizeCategory)
    .filter((cat) => Boolean(cat) && cat.categoryId !== "-1");
}

function normalizeProductList(rawProducts, ctx) {
  if (!Array.isArray(rawProducts)) return [];
  return rawProducts.map((p) => normalizeProduct(p, ctx)).filter(Boolean);
}

/**
 * Applies category, stock, price, and sort filters to a normalized product list.
 */
export function filterAndSortProducts(
  products,
  {
    categoryId = "",
    inStockOnly = false,
    minPrice = null,
    maxPrice = null,
    sort = "featured",
  } = {}
) {
  let filtered = products;

  if (categoryId) {
    filtered = filtered.filter(
      (p) => String(p.categoryId) === String(categoryId)
    );
  }
  if (inStockOnly) {
    filtered = filtered.filter((p) => !p.isOutOfStock);
  }
  if (minPrice !== null && minPrice !== "" && Number.isFinite(Number(minPrice))) {
    filtered = filtered.filter((p) => p.sellingPrice >= Number(minPrice));
  }
  if (maxPrice !== null && maxPrice !== "" && Number.isFinite(Number(maxPrice))) {
    filtered = filtered.filter((p) => p.sellingPrice <= Number(maxPrice));
  }

  const sorted = [...filtered];
  if (sort === "price_asc") {
    sorted.sort((a, b) => a.sellingPrice - b.sellingPrice);
  } else if (sort === "price_desc") {
    sorted.sort((a, b) => b.sellingPrice - a.sellingPrice);
  } else if (sort === "name_asc") {
    sorted.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === "newest") {
    sorted.sort((a, b) =>
      String(b.createdTime || "").localeCompare(String(a.createdTime || ""))
    );
  }
  return sorted;
}

/**
 * Fetches a single category and its products via Zoho Storefront API.
 */
export async function getStorefrontCategory(categoryId) {
  const env = getServerEnv();
  const [{ data, storeDomain }, cdnAssetBase] = await Promise.all([
    zohoStorefrontFetch(
      `/storefront/api/v1/categories/${encodeURIComponent(categoryId)}?format=json`
    ),
    resolveCdnAssetBase(),
  ]);
  const categoryRaw = data?.payload?.category || data?.category || data?.payload || {};
  const productsRaw =
    categoryRaw.products || data?.payload?.products || data?.products || [];

  return {
    category: normalizeCategory({ ...categoryRaw, category_id: categoryRaw.id || categoryId }),
    products: normalizeProductList(productsRaw, {
      storeDomain,
      commerceBaseUrl: env.commerceBaseUrl,
      cdnAssetBase,
      currency: env.currency,
    }),
    sortByOptions: categoryRaw.sort_by_options || [],
  };
}

/**
 * Searches storefront products using `GET /storefront/api/v1/search-products?q=...`.
 */
export async function searchStorefrontProducts(query) {
  const trimmed = (query || "").trim();
  if (!trimmed) {
    return { products: [], pagination: null };
  }

  const env = getServerEnv();
  const [{ data, storeDomain }, cdnAssetBase] = await Promise.all([
    zohoStorefrontFetch(
      `/storefront/api/v1/search-products?q=${encodeURIComponent(trimmed)}`
    ),
    resolveCdnAssetBase(),
  ]);

  const rawProducts = data?.payload?.products || [];
  return {
    products: normalizeProductList(rawProducts, {
      storeDomain,
      commerceBaseUrl: env.commerceBaseUrl,
      cdnAssetBase,
      currency: env.currency,
    }),
    pagination: data?.payload?.pagination || null,
  };
}

const MAX_ADMIN_PAGES = 25;

async function fetchAllAdminPages(basePath, listKey) {
  const collected = [];
  for (let page = 1; page <= MAX_ADMIN_PAGES; page += 1) {
    const separator = basePath.includes("?") ? "&" : "?";
    const res = await zohoAdminFetch(
      `${basePath}${separator}page=${page}&per_page=200`
    );
    const items = Array.isArray(res?.[listKey]) ? res[listKey] : [];
    collected.push(...items);
    if (!res?.page_context?.has_more_page || items.length === 0) {
      break;
    }
  }
  return collected;
}

/**
 * Fetches all storefront-visible products with authoritative variant inventory,
 * applying optional category, stock, price, search, and sort filters.
 */
export async function listCatalogProducts({
  search = "",
  categoryId = "",
  sort = "featured",
  inStockOnly = false,
  minPrice = null,
  maxPrice = null,
  page = 1,
  perPage = 24,
} = {}) {
  const env = getServerEnv();
  const config = getConfigStatus();
  const [storeDomain, cdnAssetBase] = await Promise.all([
    getOptionalStoreDomain(),
    resolveCdnAssetBase(),
  ]);

  let products = [];

  // When search is specified and Storefront Domain is ready, query Storefront Search API
  // (or combine with Admin list if Storefront Domain is not yet set).
  if (search && config.hasStorefrontDomain) {
    const searchRes = await searchStorefrontProducts(search);
    products = searchRes.products;
  } else if (config.hasAdminOAuth) {
    const [rawProducts, rawVariants] = await Promise.all([
      fetchAllAdminPages("/store/api/v1/products", "products"),
      fetchAllAdminPages("/store/api/v1/variants", "variants").catch(() => []),
    ]);

    const variantStockById = new Map();
    for (const v of rawVariants) {
      variantStockById.set(
        String(v.variant_id || v.item_id || ""),
        normalizeVariant(v, {
          storeDomain,
          commerceBaseUrl: env.commerceBaseUrl,
          cdnAssetBase,
        })
      );
    }

    products = rawProducts
      .filter((p) => p.show_in_storefront !== false && p.status !== "inactive")
      .map((raw) => {
        const normalized = normalizeProduct(raw, {
          storeDomain,
          commerceBaseUrl: env.commerceBaseUrl,
          cdnAssetBase,
          currency: env.currency,
        });
        if (!normalized) return null;

        // Enrich variants with authoritative stock from /store/api/v1/variants
        if (variantStockById.size > 0 && normalized.variants.length > 0) {
          normalized.variants = normalized.variants.map((v) => {
            const live = variantStockById.get(v.variantId);
            if (!live) return v;
            return {
              ...v,
              stockAvailable: live.stockAvailable ?? v.stockAvailable,
              isOutOfStock:
                live.stockAvailable !== null ? live.stockAvailable <= 0 : v.isOutOfStock,
              sellingPrice: live.sellingPrice || v.sellingPrice,
              labelPrice: live.labelPrice || v.labelPrice,
            };
          });
          const hasStock = normalized.variants.some((v) => v.stockAvailable !== null);
          if (hasStock) {
            normalized.stockAvailable = normalized.variants.reduce(
              (acc, v) => acc + Math.max(0, v.stockAvailable || 0),
              0
            );
            normalized.isOutOfStock = normalized.variants.every((v) => v.isOutOfStock);
          }
        }
        return normalized;
      })
      .filter(Boolean);

    if (search) {
      const q = search.toLowerCase();
      products = products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.descriptionText.toLowerCase().includes(q) ||
          p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    }
  } else if (config.hasStorefrontDomain && categoryId) {
    const catRes = await getStorefrontCategory(categoryId);
    products = catRes.products;
  } else {
    throw new ZohoApiError(
      "Zoho Commerce catalog credentials are not configured yet. Set ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, and ZOHO_STORE_DOMAIN in .env.local.",
      { status: 503, code: "ZOHO_CONFIG_MISSING", isConfigError: true }
    );
  }

  const sorted = filterAndSortProducts(products, {
    categoryId,
    inStockOnly,
    minPrice,
    maxPrice,
    sort,
  });

  const total = sorted.length;
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.min(100, Math.max(1, Number(perPage) || 24));
  const start = (safePage - 1) * safePerPage;
  const paged = sorted.slice(start, start + safePerPage);

  return {
    products: paged,
    pagination: {
      total,
      page: safePage,
      perPage: safePerPage,
      totalPages: Math.max(1, Math.ceil(total / safePerPage)),
    },
  };
}

/**
 * Fetches full product detail by product ID, prioritizing Storefront API
 * and falling back/enriching with Admin API when available.
 */
export async function getProductById(productId) {
  const env = getServerEnv();
  const config = getConfigStatus();
  const [storeDomain, cdnAssetBase] = await Promise.all([
    getOptionalStoreDomain(),
    resolveCdnAssetBase(),
  ]);

  if (storeDomain) {
    try {
      const { data } = await zohoStorefrontFetch(
        `/storefront/api/v1/products/${encodeURIComponent(productId)}?format=json`
      );
      const raw = data?.payload?.product || data?.product;
      if (raw) {
        return normalizeProduct(raw, {
          storeDomain,
          commerceBaseUrl: env.commerceBaseUrl,
          cdnAssetBase,
          currency: env.currency,
        });
      }
    } catch (err) {
      if (!config.hasAdminOAuth) throw err;
    }
  }

  if (config.hasAdminOAuth) {
    const data = await zohoAdminFetch(
      `/store/api/v1/products/editpage?product_id=${encodeURIComponent(productId)}`
    );
    const raw = data?.product;
    if (!raw) {
      throw new ZohoApiError("Product not found.", { status: 404, code: "NOT_FOUND" });
    }
    return normalizeProduct(raw, {
      storeDomain,
      commerceBaseUrl: env.commerceBaseUrl,
      cdnAssetBase,
      currency: env.currency,
    });
  }

  throw new ZohoApiError("Zoho credentials missing.", {
    status: 503,
    code: "ZOHO_CONFIG_MISSING",
    isConfigError: true,
  });
}

/**
 * Fetches a single collection by ID via Storefront API (`/storefront/api/v1/collections/{id}`).
 */
export async function getCollectionById(collectionId) {
  const env = getServerEnv();
  const [{ data, storeDomain }, cdnAssetBase] = await Promise.all([
    zohoStorefrontFetch(
      `/storefront/api/v1/collections/${encodeURIComponent(collectionId)}?format=json`
    ),
    resolveCdnAssetBase(),
  ]);
  const raw = data?.payload?.collection || data?.collection || data?.payload || {};
  const productsRaw = raw.products || data?.payload?.products || [];

  return {
    collection: {
      id: String(raw.id || collectionId),
      name: raw.name || "Collection",
      description: raw.description || "",
      handle: raw.handle || "",
      url: raw.url || "",
    },
    products: normalizeProductList(productsRaw, {
      storeDomain,
      commerceBaseUrl: env.commerceBaseUrl,
      cdnAssetBase,
      currency: env.currency,
    }),
    sortByOptions: raw.sort_by_options || [],
  };
}
