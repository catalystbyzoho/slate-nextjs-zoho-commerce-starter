import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/env", () => ({
  getConfigStatus: vi.fn(),
  getServerEnv: vi.fn(() => ({ currency: "INR" })),
}));

vi.mock("@/lib/zoho/cart", () => ({
  getCart: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  getStoreSession: vi.fn(),
  applyStoreSessionCookie: vi.fn(),
}));

vi.mock("@/components/checkout/clear-cart-on-success", () => ({
  ClearCartOnSuccess: () => null,
}));

vi.mock("@/lib/zoho/client", async () => {
  const actual = await vi.importActual("@/lib/zoho/client");
  return {
    ...actual,
    resolveCdnAssetBase: vi.fn(),
    zohoAdminFetch: vi.fn(),
    zohoStorefrontFetch: vi.fn(),
  };
});

import { getConfigStatus } from "@/lib/env";
import { GET as verifyOrderGet } from "@/app/api/checkout/verify-order/route";
import CheckoutSuccessPage from "@/app/checkout/success/page";
import { getStoreSession } from "@/lib/session";
import { getCart } from "@/lib/zoho/cart";
import {
  resolveCdnAssetBase,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import {
  applyCheckoutCoupon,
  getCheckout,
  processOfflinePayment,
  saveCheckoutAddress,
  selectShippingMethod,
  startDirectPaymentGateway,
  verifyOrderById,
} from "@/lib/zoho/checkout";

const SAMPLE_CHECKOUT = {
  checkout_id: "chk_1",
  currency_code: "INR",
  currency_symbol: "₹",
  sub_total: 1000,
  shipping_charge: 50,
  tax_total: 180,
  discount_total: 100,
  total: 1130,
  payment_url: "https://zohosecurepay.in/checkout/abc",
  is_online_payment_configured: true,
  is_offline_payment_eligible: true,
  line_items: [
    {
      line_item_id: "li1",
      item_id: "v1",
      product_id: "p1",
      name: "Tee",
      quantity: 2,
      rate: 500,
      item_total: 1000,
    },
  ],
  shipping_charge_details: [
    { shipping_charge_id: "s1", name: "Standard", shipping_charge: 50, total: 1130 },
  ],
  payment_methods: [
    { name: "card", name_formatted: "Credit/Debit Card", show_in_storefront: true },
    { name: "hidden", show_in_storefront: false },
  ],
  offline_payment_methods: [{ mode: 1001, label: "Cash on Delivery" }],
  shipping_supported_countries: [
    {
      country_code: "IN",
      country_name: "India",
      states: [{ state_code: "KA", state_name: "Karnataka" }],
    },
  ],
};

describe("Zoho checkout service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveCdnAssetBase.mockResolvedValue("https://cdn.zoho.in/org1");
    getConfigStatus.mockReturnValue({ hasAdminOAuth: true });
  });

  it("getCheckout throws EMPTY_CART when no cart/checkout ID and getCart is empty", async () => {
    getCart.mockResolvedValueOnce({
      cart: { cartId: "c1", items: [] },
      sessionUpdates: { cartId: "c1" },
    });

    await expect(getCheckout({})).rejects.toMatchObject({
      code: "EMPTY_CART",
      status: 400,
    });
  });

  it("getCheckout retries with fallback cartId when explicit checkoutId is invalid, and clears session if both fail", async () => {
    zohoStorefrontFetch
      .mockRejectedValueOnce(
        new ZohoApiError("Invalid checkout_id", { status: 400, code: "253916" })
      )
      .mockResolvedValueOnce({
        storeDomain: "shop.zoho.in",
        cookieHeader: "zcid=z",
        csrfToken: "c",
        data: { checkout: SAMPLE_CHECKOUT },
      });

    const res = await getCheckout({ cartId: "cart_good", checkoutId: "chk_stale" }, "chk_stale");
    expect(res.checkout.checkoutId).toBe("chk_1");
    expect(res.checkout.paymentMethods).toHaveLength(1);
    expect(res.sessionUpdates.cartId).toBe("chk_1");
    expect(res.sessionUpdates.checkoutId).toBe("chk_1");

    // Both fail -> throws ZohoApiError with clearedSession
    zohoStorefrontFetch.mockResolvedValueOnce({ data: {} }); // missing checkout -> 253916
    await expect(getCheckout({ cartId: "cart_bad" })).rejects.toMatchObject({
      code: "253916",
      clearedSession: expect.objectContaining({ cartId: null, checkoutId: null }),
    });
  });

  it("saveCheckoutAddress validates required fields and submits normalized customer/address payload", async () => {
    await expect(
      saveCheckoutAddress({ cartId: "c1" }, "", { firstName: "Pri" })
    ).rejects.toMatchObject({ code: "INVALID_ADDRESS", status: 400 });

    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      cookieHeader: "zcid=z",
      csrfToken: "c",
      data: { checkout: SAMPLE_CHECKOUT },
    });

    const res = await saveCheckoutAddress({ cartId: "c1" }, "chk_1", {
      firstName: "Asha",
      lastName: "Rao",
      email: "asha@example.com",
      phone: "9876543210",
      address: "100 MG Road",
      city: "Bengaluru",
      state: "KA",
      postalCode: "560001",
    });

    expect(res.checkout.checkoutId).toBe("chk_1");
    const [, init] = zohoStorefrontFetch.mock.calls[0];
    expect(init.body.customer.billing_address.attention).toBe("Asha Rao");
    expect(init.body.customer.shipping_address.country).toBe("IN");
  });

  it("selectShippingMethod and applyCheckoutCoupon update checkout state", async () => {
    await expect(
      selectShippingMethod({ cartId: "c1" }, "", "")
    ).rejects.toMatchObject({ code: "INVALID_INPUT", status: 400 });

    zohoStorefrontFetch.mockResolvedValue({
      storeDomain: "shop.zoho.in",
      cookieHeader: "zcid=z",
      csrfToken: "c",
      data: { checkout: SAMPLE_CHECKOUT },
    });

    await selectShippingMethod({ cartId: "c1" }, "chk_1", "ship_99");
    expect(zohoStorefrontFetch.mock.calls[0][1].body).toEqual({
      shipping_charge_id: "ship_99",
    });

    await applyCheckoutCoupon({ cartId: "c1" }, "chk_1", " SAVE10 ");
    expect(zohoStorefrontFetch.mock.calls[1][1].body).toEqual({
      coupon_code: "SAVE10",
    });
  });

  it("startDirectPaymentGateway returns paymentUrl or throws PAYMENT_URL_MISSING", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      cookieHeader: "zcid=z",
      csrfToken: "c",
      data: { checkout: SAMPLE_CHECKOUT },
    });

    const ok = await startDirectPaymentGateway({ cartId: "c1" }, "chk_1", "upi");
    expect(ok.paymentUrl).toBe("https://zohosecurepay.in/checkout/abc");
    expect(ok.sessionUpdates.paymentCheckoutId).toBe("chk_1");
    expect(zohoStorefrontFetch.mock.calls[0][0]).toBe("/storefront/api/v2/checkout/c1");

    zohoStorefrontFetch.mockResolvedValueOnce({
      storeDomain: "shop.zoho.in",
      cookieHeader: "zcid=z",
      csrfToken: "c",
      data: { checkout: { ...SAMPLE_CHECKOUT, payment_url: null } },
    });
    await expect(
      startDirectPaymentGateway({ cartId: "c1" }, "chk_1", "card")
    ).rejects.toMatchObject({ code: "PAYMENT_URL_MISSING", status: 400 });
  });

  it("processOfflinePayment completes order and clears cart/checkout IDs", async () => {
    zohoStorefrontFetch.mockResolvedValueOnce({
      cookieHeader: "zcid=z2",
      csrfToken: "c2",
      data: { data: { redirect_url: "/checkout/success?orderId=so_1" } },
    });

    const res = await processOfflinePayment({ cartId: "c1", checkoutId: "chk_1" }, "chk_1", 1001);
    expect(res.orderId).toBe("so_1");
    expect(res.sessionUpdates.checkoutOrderId).toBe("so_1");
    expect(res.sessionUpdates.cartId).toBeNull();
    expect(res.sessionUpdates.checkoutId).toBeNull();

    zohoStorefrontFetch.mockResolvedValueOnce({ data: { data: {} } });
    const unbound = await processOfflinePayment({
      cartId: "c1",
      checkoutOrderId: "older_order",
      paymentCheckoutId: "older_checkout",
    });
    expect(unbound.orderId).toBeNull();
    expect(unbound.sessionUpdates).toMatchObject({
      checkoutOrderId: null,
      paymentCheckoutId: null,
    });

    zohoStorefrontFetch.mockRejectedValueOnce(
      new ZohoApiError("Cart gone", { status: 400, code: "253916" })
    );
    await expect(
      processOfflinePayment({ cartId: "c1" }, "chk_1")
    ).rejects.toMatchObject({
      clearedSession: expect.objectContaining({ cartId: null, checkoutId: null }),
    });
  });

  it("verifyOrderById binds confirmations to session checkout state, checks ownership, and returns minimal projection", async () => {
    expect(await verifyOrderById("  ")).toEqual({
      verified: false,
      reason: "MISSING_ORDER_ID",
      order: null,
    });

    // Rejects sessions without checkout state without calling Admin OAuth
    expect(await verifyOrderById("so_unowned", {})).toEqual({
      verified: false,
      reason: "UNVERIFIED",
      order: null,
    });
    expect(zohoAdminFetch).not.toHaveBeenCalled();

    // Verifies the order bound during offline checkout and omits upstream details.
    zohoAdminFetch.mockResolvedValueOnce({
      salesorder: {
        salesorder_id: "so1",
        salesorder_number: "SO-001",
        status: "confirmed",
        payment_status: "paid",
        total: 999,
        sub_total: 900,
        date: "2026-12-01",
        line_items: [{ name: "Secret Item", quantity: 1 }],
      },
    });
    const completedRes = await verifyOrderById("so1", {
      checkoutOrderId: "so1",
    });
    expect(completedRes).toEqual({
      verified: true,
      source: "admin",
      order: {
        salesorderId: "so1",
        salesorderNumber: "SO-001",
        status: "confirmed",
        paymentStatus: "paid",
        total: 999,
        currencyCode: "INR",
      },
    });

    // SecurePay requires the checkout ID returned by Zoho at payment initialization.
    zohoAdminFetch.mockResolvedValueOnce({
      salesorder: {
        salesorder_id: "so2",
        checkout_id: "chk_2",
        status: "confirmed",
        total: 500,
      },
    });
    const checkoutMatchRes = await verifyOrderById("so2", {
      paymentCheckoutId: "chk_2",
    });
    expect(checkoutMatchRes).toMatchObject({ verified: true, source: "admin" });

    // An email or active cart does not prove that the order belongs to this session.
    zohoAdminFetch.mockResolvedValueOnce({
      salesorder: {
        salesorder_id: "so_other",
        checkout_id: "chk_other",
        email: "shared@example.test",
        total: 1200,
      },
    });
    expect(
      await verifyOrderById("so_other", {
        checkoutId: "chk_other",
        paymentCheckoutId: "chk_mine",
        checkoutEmail: "shared@example.test",
      })
    ).toEqual({
      verified: false,
      reason: "UNVERIFIED",
      order: null,
    });

    // Admin lookup fails
    zohoAdminFetch.mockRejectedValueOnce(new Error("not found"));
    expect(await verifyOrderById("so3", { paymentCheckoutId: "chk_3" })).toEqual({
      verified: false,
      reason: "UNVERIFIED",
      order: null,
    });

    // Unconfigured
    getConfigStatus.mockReturnValueOnce({ hasAdminOAuth: false });
    expect(await verifyOrderById("so4", { paymentCheckoutId: "chk_4" })).toEqual({
      verified: false,
      reason: "UNVERIFIED",
      order: null,
    });

  });

  it("only exposes confirmation through the API and success page to the checkout session", async () => {
    zohoAdminFetch.mockResolvedValue({
      salesorder: {
        salesorder_id: "so1",
        salesorder_number: "SO-DEMO",
        checkout_id: "checkout_a",
        total: 999,
      },
    });
    const renderReceipt = async () => renderToStaticMarkup(
      await CheckoutSuccessPage({ searchParams: Promise.resolve({ orderId: "so1" }) }),
    );
    const fetchReceipt = () => verifyOrderGet(
      new Request("https://store.example/api/checkout/verify-order?orderId=so1"),
    );

    getStoreSession.mockResolvedValue({ paymentCheckoutId: "checkout_b" });
    expect(await (await fetchReceipt()).json()).toEqual({
      verified: false, reason: "UNVERIFIED", order: null,
    });
    expect(await renderReceipt()).not.toContain("SO-DEMO");

    getStoreSession.mockResolvedValue({ paymentCheckoutId: "checkout_a" });
    expect(await (await fetchReceipt()).json()).toMatchObject({
      verified: true, order: { salesorderNumber: "SO-DEMO" },
    });
    expect(await renderReceipt()).toContain("SO-DEMO");
  });
});
