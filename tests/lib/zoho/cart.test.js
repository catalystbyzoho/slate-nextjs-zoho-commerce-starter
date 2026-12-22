import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getConfigStatus: vi.fn(),
  getServerEnv: vi.fn(),
}));

vi.mock("@/lib/zoho/client", async () => {
  const actual = await vi.importActual("@/lib/zoho/client");
  return {
    ...actual,
    resolveCdnAssetBase: vi.fn(),
    resolveStoreDomain: vi.fn(),
    zohoAdminFetch: vi.fn(),
    zohoStorefrontFetch: vi.fn(),
  };
});

import { getConfigStatus, getServerEnv } from "@/lib/env";
import {
  resolveCdnAssetBase,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import {
  addToCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from "@/lib/zoho/cart";

describe("Zoho cart service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServerEnv.mockReturnValue({ currency: "INR" });
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: true,
      hasStorefrontDomain: true,
    });
    resolveCdnAssetBase.mockResolvedValue("https://cdn.zoho.in/org1");
  });

  it("getCart returns empty cart with null sessionUpdates when unconfigured", async () => {
    getConfigStatus.mockReturnValue({
      hasAdminOAuth: false,
      hasStorefrontDomain: false,
    });
    const res = await getCart();
    expect(res).toEqual({
      cart: expect.objectContaining({ cartId: null, count: 0, items: [] }),
      sessionUpdates: null,
      storeDomain: null,
    });
  });

  it("getCart recovers transparently from stale cart error by stripping zcid cookie and retrying", async () => {
    zohoStorefrontFetch
      .mockRejectedValueOnce(
        new ZohoApiError("Cart does not exist.", { status: 400, code: "253916" })
      )
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "csrfc=fresh",
        csrfToken: "fresh",
        data: { payload: { cart_id: "new_cart", line_items: [] } },
      });

    const res = await getCart({
      cartId: "stale_cart",
      checkoutId: "stale_cart",
      zohoCookieHeader: "zcid=stale_cookie; csrfc=old; extra=1",
      zohoCsrfToken: "old",
    });

    expect(zohoStorefrontFetch).toHaveBeenNthCalledWith(
      2,
      "/storefront/api/v1/cart",
      expect.objectContaining({
        cookieHeader: "csrfc=old; extra=1",
      })
    );
    expect(res.cart.cartId).toBe("new_cart");
    expect(res.sessionUpdates.cartId).toBe("new_cart");
    expect(res.sessionUpdates.checkoutId).toBeNull();
  });

  it("getCart clears cart on payload error code without throwing", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      cookieHeader: "csrfc=c1",
      csrfToken: "c1",
      data: { payload: { code: "253916", cart_id: "bad" } },
    });

    const res = await getCart({ cartId: "bad", checkoutId: "bad" });
    expect(res.cart.cartId).toBeNull();
    expect(res.sessionUpdates.cartId).toBeNull();
    expect(res.sessionUpdates.checkoutId).toBeNull();
  });

  it("addToCart validates variantId, integer quantity bounds, and stock availability", async () => {
    await expect(addToCart({}, { productVariantId: "" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      status: 400,
    });

    for (const badQty of [0, -1, 100, 1.5, "abc"]) {
      await expect(
        addToCart({}, { productVariantId: "v1", quantity: badQty })
      ).rejects.toMatchObject({
        code: "INVALID_QUANTITY",
        status: 400,
      });
    }

    zohoAdminFetch.mockResolvedValueOnce({
      variant: { variant_id: "v1", stock_available: 0 },
    });
    await expect(
      addToCart({}, { productVariantId: "v1", quantity: 1 })
    ).rejects.toMatchObject({ code: "OUT_OF_STOCK", status: 400 });

    zohoAdminFetch.mockResolvedValueOnce({
      variant: { variant_id: "v1", stock_available: 2 },
    });
    await expect(
      addToCart({}, { productVariantId: "v1", quantity: 5 })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", status: 400 });
  });

  it("addToCart recovers from stale cartId, tolerates Admin stock lookup errors, and passes customFields", async () => {
    zohoAdminFetch.mockRejectedValueOnce(new Error("admin timeout"));
    zohoStorefrontFetch
      .mockRejectedValueOnce(
        new ZohoApiError("Invalid value passed for cart_id", {
          status: 400,
          code: "107401",
        })
      )
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "zcid=fresh; csrfc=tok",
        csrfToken: "tok",
        data: {
          payload: {
            cart_id: "fresh_cart",
            message: "Added!",
            line_items: [{ variant_id: "v1", quantity: 2, selling_price: 500 }],
          },
        },
      });

    const res = await addToCart(
      { cartId: "old_cart", checkoutId: "old_cart", zohoCookieHeader: "zcid=old" },
      {
        productVariantId: "v1",
        quantity: 2,
        customFields: [{ label: "Gift Note", value: "Hi" }],
      }
    );

    expect(zohoStorefrontFetch).toHaveBeenNthCalledWith(
      2,
      "/storefront/api/v1/cart",
      expect.objectContaining({
        method: "POST",
        cookieHeader: "",
        body: {
          product_variant_id: "v1",
          quantity: "2",
          custom_fields: [{ label: "Gift Note", value: "Hi" }],
        },
      })
    );
    expect(res.cart.cartId).toBe("fresh_cart");
    expect(res.message).toBe("Added!");
    expect(res.sessionUpdates.checkoutId).toBeNull();
  });

  it("updateCartItem delegates qty=0 to removeCartItem, falls back to addToCart when no cart exists, and clears stale cart on failure", async () => {
    // qty=0 on empty cart -> removeCartItem returns empty message
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      cookieHeader: "",
      csrfToken: null,
      data: { payload: {} },
    });
    const zeroRes = await updateCartItem({}, { productVariantId: "v1", quantity: 0 });
    expect(zeroRes.message).toBe("Cart is already empty.");

    // No cartId in session and getCart returns empty -> falls back to addToCart
    zohoAdminFetch.mockResolvedValue({ variant: { variant_id: "v1", stock_available: 10 } });
    zohoStorefrontFetch
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "csrfc=c1",
        csrfToken: "c1",
        data: { payload: {} },
      })
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "zcid=z2; csrfc=c1",
        csrfToken: "c1",
        data: { payload: { cart_id: "c_created", line_items: [{ variant_id: "v1", quantity: 3 }] } },
      });

    const added = await updateCartItem({}, { productVariantId: "v1", quantity: 3 });
    expect(added.cart.cartId).toBe("c_created");

    // Existing cartId PUT fails with invalid cart -> throws with clearedSession attached
    zohoStorefrontFetch.mockRejectedValueOnce(
      new ZohoApiError("Cart does not exist", { status: 400, code: "253916" })
    );
    await expect(
      updateCartItem(
        { cartId: "gone_cart", checkoutId: "gone_cart" },
        { productVariantId: "v1", quantity: 2 }
      )
    ).rejects.toMatchObject({
      code: "253916",
      clearedSession: expect.objectContaining({ cartId: null, checkoutId: null }),
    });
  });

  it("removeCartItem re-fetches cart after DELETE and handles stale cart errors gracefully", async () => {
    zohoStorefrontFetch
      .mockResolvedValueOnce({
        data: { payload: { message: "Removed item" } },
        cookieHeader: "zcid=z1",
        csrfToken: "t1",
      })
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "zcid=z1",
        csrfToken: "t1",
        data: { payload: { cart_id: "c1", line_items: [] } },
      });

    const res = await removeCartItem(
      { cartId: "c1", checkoutId: "c1" },
      { productVariantId: "v1" }
    );
    expect(res.message).toBe("Removed item");
    expect(res.cart.items).toEqual([]);
    expect(res.sessionUpdates.checkoutId).toBeNull();

    // Invalid cart during DELETE clears gracefully
    zohoStorefrontFetch.mockRejectedValueOnce(
      new ZohoApiError("Cart does not exist", { status: 400, code: "253916" })
    );
    const cleared = await removeCartItem(
      { cartId: "stale" },
      { productVariantId: "v1" }
    );
    expect(cleared.message).toBe("Cart cleared.");
    expect(cleared.sessionUpdates.cartId).toBeNull();
  });
});
