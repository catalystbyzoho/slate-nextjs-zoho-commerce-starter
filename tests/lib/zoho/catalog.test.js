import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getConfigStatus: vi.fn(),
  getServerEnv: vi.fn(),
}));

vi.mock("@/lib/zoho/client", async () => {
  const actual = await vi.importActual("@/lib/zoho/client");
  return {
    ...actual,
    resolveStoreDomain: vi.fn(),
    resolveCdnAssetBase: vi.fn(),
    zohoAdminFetch: vi.fn(),
    zohoStorefrontFetch: vi.fn(),
  };
});

import { getConfigStatus, getServerEnv } from "@/lib/env";
import {
  resolveCdnAssetBase,
  resolveStoreDomain,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import {
  getCollectionById,
  getProductById,
  getStorefrontCategory,
  getStoreMeta,
  listCatalogProducts,
  listCategories,
  searchStorefrontProducts,
} from "@/lib/zoho/catalog";

describe("Zoho catalog service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServerEnv.mockReturnValue({
      commerceBaseUrl: "https://commerce.zoho.in",
      currency: "INR",
    });
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: true,
      hasStorefrontDomain: true,
    });
    resolveStoreDomain.mockResolvedValue("shop.zoho.in");
    resolveCdnAssetBase.mockResolvedValue("https://cdn.zoho.in/org1");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("getStoreMeta fetches store metadata", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: { payload: { store_name: "Demo" } },
    });
    expect(await getStoreMeta()).toEqual({
      storeDomain: "shop.zoho.in",
      meta: { store_name: "Demo" },
    });
  });

  it("listCategories filters out root categoryId -1", async () => {
    zohoAdminFetch.mockResolvedValueOnce({
      categories: [
        { category_id: "-1", name: "All" },
        { category_id: "10", name: "Shirts" },
        { id: "20", category_name: "Mugs" },
      ],
    });
    const cats = await listCategories();
    expect(cats.map((c) => c.categoryId)).toEqual(["10", "20"]);
  });

  it("getStorefrontCategory normalizes category and products", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: {
        payload: {
          category: {
            id: "12",
            name: "Accessories",
            sort_by_options: ["price_asc"],
            products: [{ product_id: "p1", name: "Cap", selling_price: 300 }],
          },
        },
      },
    });

    const res = await getStorefrontCategory("12");
    expect(res.category.categoryId).toBe("12");
    expect(res.products).toHaveLength(1);
    expect(res.sortByOptions).toEqual(["price_asc"]);
  });

  it("searchStorefrontProducts short-circuits empty/whitespace queries", async () => {
    expect(await searchStorefrontProducts("   ")).toEqual({
      products: [],
      pagination: null,
    });
    expect(zohoStorefrontFetch).not.toHaveBeenCalled();

    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: {
        payload: {
          products: [{ product_id: "p2", name: "Bottle" }],
          pagination: { total: 1 },
        },
      },
    });
    const res = await searchStorefrontProducts("bottle 1L");
    expect(zohoStorefrontFetch).toHaveBeenCalledWith(
      "/storefront/api/v1/search-products?q=bottle%201L"
    );
    expect(res.products).toHaveLength(1);
  });

  it("listCatalogProducts filters, enriches variant stock, sorts, and paginates", async () => {
    zohoAdminFetch
      .mockResolvedValueOnce({
        products: [
          {
            product_id: "1",
            name: "Zebra Jacket",
            category_id: "catA",
            created_time: "2026-01-01",
            variants: [{ variant_id: "v1", selling_price: 2000, sku: "ZEB-1" }],
          },
          {
            product_id: "2",
            name: "Alpha Shirt",
            category_id: "catA",
            created_time: "2026-03-01",
            variants: [{ variant_id: "v2", selling_price: 500, sku: "ALP-2" }],
          },
          {
            product_id: "3",
            name: "Hidden Draft",
            show_in_storefront: false,
            variants: [{ variant_id: "v3", selling_price: 100 }],
          },
          {
            product_id: "4",
            name: "Inactive Item",
            status: "inactive",
            variants: [{ variant_id: "v4", selling_price: 100 }],
          },
          {
            product_id: "5",
            name: "Beta Socks",
            category_id: "catB",
            created_time: "2026-02-01",
            variants: [{ variant_id: "v5", selling_price: 150 }],
          },
        ],
      })
      .mockResolvedValueOnce({
        variants: [
          { variant_id: "v1", stock_available: 0, selling_price: 2000 },
          { variant_id: "v2", stock_available: 8, selling_price: 500 },
          { variant_id: "v5", stock_available: 4, selling_price: 150 },
        ],
      });

    const res = await listCatalogProducts({
      categoryId: "catA",
      inStockOnly: true,
      minPrice: 400,
      maxPrice: 2500,
      sort: "price_asc",
      page: 0,
      perPage: 500,
    });

    // Only Alpha Shirt (catA, in stock, 500) survives
    expect(res.products.map((p) => p.productId)).toEqual(["2"]);
    expect(res.products[0].stockAvailable).toBe(8);
    expect(res.pagination).toEqual({
      total: 1,
      page: 1,
      perPage: 100,
      totalPages: 1,
    });
  });

  it("listCatalogProducts supports SKU search in admin fallback, sorting variants, and Storefront search", async () => {
    // Storefront search path when domain + search present
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: {
        payload: {
          products: [
            { product_id: "10", name: "B", selling_price: 300, created_time: "2026-01-01" },
            { product_id: "11", name: "A", selling_price: 100, created_time: "2026-02-01" },
          ],
        },
      },
    });
    const sfRes = await listCatalogProducts({ search: "item", sort: "name_asc" });
    expect(sfRes.products.map((p) => p.name)).toEqual(["A", "B"]);

    // Admin fallback search by SKU when storefront domain absent, plus variants fetch failing
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: true,
      hasStorefrontDomain: false,
    });
    zohoAdminFetch
      .mockResolvedValueOnce({
        products: [
          {
            product_id: "20",
            name: "Mug",
            created_time: "2026-01-01",
            variants: [{ variant_id: "m1", sku: "MUG-RED", selling_price: 300 }],
          },
          {
            product_id: "21",
            name: "Plate",
            created_time: "2026-02-01",
            variants: [{ variant_id: "pl1", sku: "PLT-1", selling_price: 900 }],
          },
        ],
      })
      .mockRejectedValueOnce(new Error("variants endpoint down"));

    const skuRes = await listCatalogProducts({ search: "mug-red", sort: "newest" });
    expect(skuRes.products.map((p) => p.productId)).toEqual(["20"]);
  });

  it("listCatalogProducts paginates across multiple Admin API pages when has_more_page is true", async () => {
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: true,
      hasStorefrontDomain: false,
    });
    zohoAdminFetch.mockImplementation(async (url) => {
      if (url.startsWith("/store/api/v1/products?page=1")) {
        return {
          products: [{ product_id: "p1", name: "Item 1", variants: [{ variant_id: "v1" }] }],
          page_context: { has_more_page: true },
        };
      }
      if (url.startsWith("/store/api/v1/products?page=2")) {
        return {
          products: [{ product_id: "p2", name: "Item 2", variants: [{ variant_id: "v2" }] }],
          page_context: { has_more_page: false },
        };
      }
      if (url.startsWith("/store/api/v1/variants?page=1")) {
        return {
          variants: [{ variant_id: "v1", stock_available: 4 }],
          page_context: { has_more_page: true },
        };
      }
      return {
        variants: [{ variant_id: "v2", stock_available: 9 }],
        page_context: { has_more_page: false },
      };
    });

    const res = await listCatalogProducts();
    expect(res.products.map((p) => [p.productId, p.stockAvailable])).toEqual([
      ["p1", 4],
      ["p2", 9],
    ]);
  });

  it("listCatalogProducts falls back to Storefront category or throws 503 when unconfigured", async () => {
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: false,
      hasStorefrontDomain: true,
    });
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: { payload: { category: { id: "5", products: [] } } },
    });
    const catOnly = await listCatalogProducts({ categoryId: "5" });
    expect(catOnly.products).toEqual([]);

    getConfigStatus.mockReturnValue({
      hasAdminOAuth: false,
      hasStorefrontDomain: false,
    });
    await expect(listCatalogProducts()).rejects.toMatchObject({
      status: 503,
      code: "ZOHO_CONFIG_MISSING",
      isConfigError: true,
    });
  });

  it("getProductById prefers Storefront API, falls back to Admin editpage, and throws 404/503 appropriately", async () => {
    // 1. Storefront succeeds
    zohoStorefrontFetch.mockResolvedValueOnce({
      data: { payload: { product: { product_id: "p1", name: "Lamp" } } },
    });
    expect((await getProductById("p1")).name).toBe("Lamp");

    // 2. Storefront fails -> Admin editpage succeeds
    zohoStorefrontFetch.mockRejectedValueOnce(new Error("404 on storefront"));
    zohoAdminFetch.mockResolvedValueOnce({
      product: { product_id: "p2", name: "Desk" },
    });
    expect((await getProductById("p2")).name).toBe("Desk");

    // 3. Admin returns no product -> 404
    zohoStorefrontFetch.mockRejectedValueOnce(new Error("miss"));
    zohoAdminFetch.mockResolvedValueOnce({});
    await expect(getProductById("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });

    // 4. Unconfigured -> 503
    resolveStoreDomain.mockRejectedValueOnce(new Error("no domain"));
    getConfigStatus.mockReturnValue({ hasAdminOAuth: false });
    await expect(getProductById("p3")).rejects.toBeInstanceOf(ZohoApiError);
  });

  it("getCollectionById normalizes collection metadata and products", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      data: {
        payload: {
          collection: {
            id: "col-1",
            name: "Summer",
            products: [{ product_id: "p9", name: "Shorts" }],
            sort_by_options: ["newest"],
          },
        },
      },
    });
    const res = await getCollectionById("col-1");
    expect(res.collection).toMatchObject({ id: "col-1", name: "Summer" });
    expect(res.products).toHaveLength(1);
    expect(res.sortByOptions).toEqual(["newest"]);
  });
});
