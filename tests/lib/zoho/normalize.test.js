import { describe, expect, it } from "vitest";
import {
  normalizeCart,
  normalizeCategory,
  normalizeProduct,
  normalizeVariant,
  resolveLineItemImageUrl,
  resolveZohoImageUrl,
} from "@/lib/zoho/normalize";

describe("resolveZohoImageUrl", () => {
  it("returns null for invalid inputs and preserves full URLs", () => {
    expect(resolveZohoImageUrl(null, "shop.in")).toBeNull();
    expect(resolveZohoImageUrl("", "shop.in")).toBeNull();
    expect(resolveZohoImageUrl(123, "shop.in")).toBeNull();
    expect(resolveZohoImageUrl("https://cdn.example.com/a.jpg", "shop.in")).toBe(
      "https://cdn.example.com/a.jpg"
    );
    expect(resolveZohoImageUrl("http://cdn.example.com/a.jpg", "shop.in")).toBe(
      "http://cdn.example.com/a.jpg"
    );
  });

  it("prefixes storeDomain or fallback commerceBaseUrl for relative paths", () => {
    expect(resolveZohoImageUrl("img/a.png", "shop.example.test")).toBe(
      "https://shop.example.test/img/a.png"
    );
    expect(resolveZohoImageUrl("/img/a.png", "shop.example.test")).toBe(
      "https://shop.example.test/img/a.png"
    );
    expect(resolveZohoImageUrl("img/a.png", "", "https://commerce.zoho.com")).toBe(
      "https://commerce.zoho.com/img/a.png"
    );
  });
});

describe("resolveLineItemImageUrl", () => {
  it("prefers CDN asset base with encoded product-images or variant-images path", () => {
    expect(
      resolveLineItemImageUrl(
        { product_id: 101, variant_id: 202, image_name: "Blue Shirt.jpg" },
        { cdnAssetBase: "https://cdn.example.test/org-example-1" }
      )
    ).toBe("https://cdn.example.test/org-example-1/product-images/101-Blue%20Shirt.jpg");

    expect(
      resolveLineItemImageUrl(
        { variant_id: 202, image_name: "var.png" },
        { cdnAssetBase: "https://cdn.example.test/org-example-1" }
      )
    ).toBe("https://cdn.example.test/org-example-1/variant-images/202-var.png");
  });

  it("falls back to image_url, image.url, or image_name + image_document_id", () => {
    expect(
      resolveLineItemImageUrl(
        { image_url: "/media/item.jpg" },
        { storeDomain: "shop.in" }
      )
    ).toBe("https://shop.in/media/item.jpg");

    expect(
      resolveLineItemImageUrl(
        { image_name: "pic.jpg", image_document_id: "doc99" },
        { storeDomain: "shop.in" }
      )
    ).toBe("https://shop.in/product-images/pic.jpg/doc99");
  });
});

describe("normalizeVariant", () => {
  it("returns null for nullish input", () => {
    expect(normalizeVariant(null)).toBeNull();
  });

  it("normalizes Storefront variant shape with options and explicit images", () => {
    const v = normalizeVariant(
      {
        variant_id: 901,
        sku: "TEE-BLK-M",
        name: "Black / M",
        selling_price: "799",
        label_price: "999",
        stock_available: 4,
        is_returnable: true,
        options: [{ id: 1, name: "Color", value: "Black", color_code: "#000" }],
        images: [{ id: 11, url: "/v/1.jpg", is_featured: true }],
      },
      { storeDomain: "shop.in" }
    );

    expect(v).toMatchObject({
      variantId: "901",
      sku: "TEE-BLK-M",
      name: "Black / M",
      sellingPrice: 799,
      labelPrice: 999,
      stockAvailable: 4,
      isOutOfStock: false,
      isReturnable: true,
      options: [{ id: "1", name: "Color", value: "Black", colorCode: "#000" }],
      images: [{ id: "11", url: "https://shop.in/v/1.jpg", isFeatured: true }],
    });
  });

  it("extracts Admin attribute_name1..3 options, sorted documents, and stock edge cases", () => {
    const v = normalizeVariant(
      {
        item_id: "555",
        variant_name: "Blue - L",
        rate: "bad-number",
        stock_on_hand: 0,
        attribute_name1: "Color",
        attribute_option_name1: "Blue",
        attribute_option_id1: 10,
        attribute_name2: "Size",
        attribute_option_name2: "L",
        documents: [
          { document_id: "d2", file_name: "b.jpg", attachment_order: 2 },
          { document_id: "d1", file_name: "a.jpg", attachment_order: 1 },
          { document_id: "missing-name" },
        ],
      },
      { cdnAssetBase: "https://cdn.example.test/org-example-1" }
    );

    expect(v.sellingPrice).toBe(0);
    expect(v.stockAvailable).toBe(0);
    expect(v.isOutOfStock).toBe(true);
    expect(v.options).toEqual([
      { id: "10", name: "Color", value: "Blue", colorCode: "" },
      { id: "2-L", name: "Size", value: "L", colorCode: "" },
    ]);
    expect(v.images.map((i) => i.id)).toEqual(["d1", "d2"]);
    expect(v.images[0].url).toBe(
      "https://cdn.example.test/org-example-1/variant-images/555-a.jpg"
    );
  });

  it("respects inactive status when stock is untracked and boolean is_out_of_stock override", () => {
    expect(normalizeVariant({ id: "1", status: "inactive" }).isOutOfStock).toBe(
      true
    );
    expect(
      normalizeVariant({
        id: "2",
        stock_available: 10,
        is_out_of_stock: true,
      }).isOutOfStock
    ).toBe(true);
    expect(
      normalizeVariant({ id: "3", stock_available: "" }).stockAvailable
    ).toBeNull();
  });
});

describe("normalizeProduct", () => {
  it("returns null for nullish input and handles missing fields with defaults", () => {
    expect(normalizeProduct(null)).toBeNull();
    const p = normalizeProduct({ product_id: 1 });
    expect(p).toMatchObject({
      productId: "1",
      name: "Untitled Product",
      sellingPrice: 0,
      labelPrice: 0,
      currency: "INR",
      isOutOfStock: false,
      stockAvailable: null,
      showInStorefront: true,
      images: [],
      primaryImage: null,
      variants: [],
    });
  });

  it("aggregates variant stock, strips HTML descriptions, and chooses image fallback order", () => {
    const p = normalizeProduct(
      {
        product_id: 42,
        name: "Canvas Tote",
        seo_url: "canvas-tote",
        description: "<p>Heavyweight&nbsp;cotton tote bag.</p>",
        variants: [
          {
            variant_id: "v1",
            selling_price: 500,
            stock_available: 3,
            images: [{ url: "/v1.jpg" }],
          },
          {
            variant_id: "v2",
            selling_price: 550,
            stock_available: 0,
          },
        ],
      },
      { storeDomain: "shop.in", currency: "USD" }
    );

    expect(p.handle).toBe("canvas-tote");
    expect(p.descriptionText).toBe("Heavyweight cotton tote bag.");
    expect(p.shortDescription).toBe("Heavyweight cotton tote bag.");
    expect(p.sellingPrice).toBe(500);
    expect(p.stockAvailable).toBe(3);
    expect(p.isOutOfStock).toBe(false);
    expect(p.currency).toBe("USD");
    expect(p.primaryImage).toBe("https://shop.in/v1.jpg");
  });

  it("marks product out of stock when all variants are out of stock", () => {
    const p = normalizeProduct({
      id: 9,
      variants: [
        { id: "a", stock_available: 0 },
        { id: "b", stock_available: -2 },
      ],
    });
    expect(p.stockAvailable).toBe(0);
    expect(p.isOutOfStock).toBe(true);
  });
});

describe("normalizeCategory and normalizeCart", () => {
  it("normalizes category shapes", () => {
    expect(normalizeCategory(null)).toBeNull();
    expect(
      normalizeCategory({
        id: 77,
        category_name: "Apparel",
        description: "<p>Wearables</p>",
        seo_url: "apparel",
        parent_category_id: 10,
        product_count: 14,
      })
    ).toEqual({
      categoryId: "77",
      name: "Apparel",
      description: "Wearables",
      handle: "apparel",
      parentCategoryId: "10",
      productCount: 14,
    });
  });

  it("normalizes empty and populated carts", () => {
    const empty = normalizeCart(null);
    expect(empty).toMatchObject({
      cartId: null,
      count: 0,
      currency: "INR",
      subTotal: 0,
      totalPrice: 0,
      checkoutUrl: "/checkout",
      items: [],
    });

    const populated = normalizeCart(
      {
        cart: { cart_id: "c9" },
        bcy_sub_total: 1500,
        currency_code: "INR",
        items: [
          {
            product_variant_id: "v1",
            product_id: "p1",
            name: "Mug",
            quantity: 2,
            rate: 750,
            stock_available: 2,
            minimum_order_quantity: 1,
            maximum_order_quantity: 5,
            image_url: "/mug.jpg",
          },
          {
            item_id: "v2",
            name: "SoldOut",
            quantity: 1,
            selling_price: 200,
            stock_available: 0,
          },
        ],
      },
      { storeDomain: "shop.in" }
    );

    expect(populated.cartId).toBe("c9");
    expect(populated.count).toBe(3);
    expect(populated.subTotal).toBe(1500);
    expect(populated.totalPrice).toBe(1500);
    expect(populated.items[0]).toMatchObject({
      variantId: "v1",
      totalPrice: 1500,
      minimumOrderQuantity: 1,
      maximumOrderQuantity: 5,
      isOutOfStock: false,
      imageUrl: "https://shop.in/mug.jpg",
    });
    expect(populated.items[1].isOutOfStock).toBe(true);
  });
});
