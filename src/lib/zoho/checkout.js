import { getConfigStatus } from "@/lib/env";
import { getCart } from "@/lib/zoho/cart";
import {
  getCookieNames,
  isInvalidCartError,
  logZohoCartDebug,
  redactId,
  resolveCdnAssetBase,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import { resolveLineItemImageUrl } from "@/lib/zoho/normalize";

function normalizeCheckoutPayload(rawCheckout, storeDomain, cdnAssetBase) {
  if (!rawCheckout) return null;

  const lineItems = Array.isArray(rawCheckout.line_items)
    ? rawCheckout.line_items.map((item) => ({
        lineItemId: String(item.line_item_id || ""),
        itemId: String(item.item_id || ""),
        productId: String(item.product_id || ""),
        name: item.name || "Product",
        quantity: Number(item.quantity) || 1,
        rate: Number(item.rate ?? 0),
        itemTotal: Number(item.item_total ?? 0),
        itemTotalFormatted: item.item_total_formatted || null,
        imageUrl: resolveLineItemImageUrl(item, { storeDomain, cdnAssetBase }),
      }))
    : [];

  const shippingOptions = Array.isArray(rawCheckout.shipping_charge_details)
    ? rawCheckout.shipping_charge_details.map((s) => ({
        shippingChargeId: String(s.shipping_charge_id || ""),
        name: s.name || "Shipping",
        deliveryTitle: s.delivery_title || "",
        shippingCharge: Number(s.shipping_charge ?? 0),
        shippingChargeFormatted: s.shipping_charge_formatted || null,
        total: Number(s.total ?? 0),
        totalFormatted: s.total_formatted || null,
      }))
    : [];

  const paymentMethods = Array.isArray(rawCheckout.payment_methods)
    ? rawCheckout.payment_methods
        .filter((pm) => pm.show_in_storefront !== false)
        .map((pm) => ({
          name: pm.name || "",
          label: pm.name_formatted || pm.name || "",
          description: pm.description || "",
          isOffline: Boolean(pm.is_offline_payment_method),
          mode: pm.mode ?? null,
          additionalCharges: Number(pm.additional_charges ?? 0),
          total: pm.total !== undefined ? Number(pm.total) : null,
          totalFormatted: pm.total_formatted || null,
        }))
    : [];

  const offlineMethods = Array.isArray(rawCheckout.offline_payment_methods)
    ? rawCheckout.offline_payment_methods.map((om) => ({
        mode: om.mode,
        paymentMode: om.payment_mode || "cash_on_delivery",
        label: om.label || "Cash on Delivery",
        gatewayId: om.gateway_id ? String(om.gateway_id) : "",
        total: om.total !== undefined ? Number(om.total) : null,
      }))
    : [];

  const supportedCountries = Array.isArray(rawCheckout.shipping_supported_countries)
    ? rawCheckout.shipping_supported_countries.map((c) => ({
        code: c.country_code || "",
        name: c.country_name || "",
        states: Array.isArray(c.states)
          ? c.states.map((st) => ({
              code: st.state_code || "",
              name: st.state_name || "",
            }))
          : [],
      }))
    : [];

  return {
    checkoutId: rawCheckout.checkout_id || "",
    currencyCode: rawCheckout.currency_code || "INR",
    currencySymbol: rawCheckout.currency_symbol || "₹",
    subTotal: Number(rawCheckout.sub_total ?? 0),
    shippingCharge: Number(rawCheckout.shipping_charge ?? 0),
    taxTotal: Number(rawCheckout.tax_total ?? 0),
    discountTotal: Number(rawCheckout.discount_total ?? 0),
    total: Number(rawCheckout.total ?? rawCheckout.sub_total ?? 0),
    totalFormatted: rawCheckout.total_formatted || null,
    coupon: rawCheckout.coupon || null,
    couponError: rawCheckout.coupon_error || "",
    customer: rawCheckout.customer || {},
    shippingAddress: rawCheckout.shipping_address || {},
    billingAddress: rawCheckout.billing_address || {},
    shippingAddressAvailable: Boolean(rawCheckout.shipping_address_available),
    selectedShippingChargeId: rawCheckout.shipping_charge_id
      ? String(rawCheckout.shipping_charge_id)
      : "",
    selectedShippingCharge: rawCheckout.selected_shipping_charge || "",
    shippingOptions,
    paymentMethods,
    offlineMethods,
    isOnlinePaymentConfigured: Boolean(rawCheckout.is_online_payment_configured),
    isOfflinePaymentEligible: Boolean(rawCheckout.is_offline_payment_eligible),
    paymentUrl: rawCheckout.payment_url || null,
    supportedCountries,
    lineItems,
  };
}

async function resolveActiveCheckoutId(session, explicitId) {
  let activeSession = { ...session };
  const sessionIds = [activeSession.cartId, activeSession.checkoutId];
  let id = (explicitId && sessionIds.includes(explicitId)
    ? explicitId
    : activeSession.cartId || activeSession.checkoutId || "").trim();

  if (!id) {
    const cartRes = await getCart(activeSession);
    activeSession = cartRes.sessionUpdates || activeSession;
    id = cartRes.cart?.cartId || "";
    if (id && (cartRes.cart?.items?.length || 0) === 0) {
      id = "";
    }
  }

  if (!id) {
    throw new ZohoApiError(
      "Your cart is empty. Add items before starting checkout.",
      { status: 400, code: "EMPTY_CART" }
    );
  }

  return { id, activeSession };
}

function makeClearedCartError(err, activeSession) {
  const clearedSession = {
    ...activeSession,
    cartId: null,
    checkoutId: null,
  };
  return new ZohoApiError(
    err?.message || "Cart does not exist. Please add items to your cart again.",
    {
      status: err?.status || 400,
      code: String(err?.code || "253916"),
      clearedSession,
    }
  );
}

async function executeCheckoutRequest(session, explicitCheckoutId, operation, requestFn) {
  const { id, activeSession } = await resolveActiveCheckoutId(
    session,
    explicitCheckoutId
  );

  const runOnce = async (targetId) => {
    const result = await requestFn(targetId, activeSession);
    if (!result?.data?.checkout) {
      throw new ZohoApiError(
        "Cart does not exist. Please add items to your cart again.",
        { status: 404, code: "253916" }
      );
    }
    return result;
  };

  let res;
  try {
    res = await runOnce(id);
  } catch (err) {
    if (isInvalidCartError(err)) {
      const fallbackCartId = (activeSession.cartId || "").trim();
      if (fallbackCartId && fallbackCartId !== id) {
        logZohoCartDebug("warn", `${operation}_retry_with_cartId`, {
          staleCheckoutId: redactId(id),
          cartId: redactId(fallbackCartId),
          errorCode: err.code,
        });
        try {
          res = await runOnce(fallbackCartId);
        } catch (retryErr) {
          if (isInvalidCartError(retryErr)) {
            logZohoCartDebug("warn", `${operation}_cart_not_found`, {
              checkoutId: redactId(fallbackCartId),
              errorCode: retryErr.code,
            });
            throw makeClearedCartError(retryErr, activeSession);
          }
          throw retryErr;
        }
      } else {
        logZohoCartDebug("warn", `${operation}_cart_not_found`, {
          checkoutId: redactId(id),
          errorCode: err.code,
        });
        throw makeClearedCartError(err, activeSession);
      }
    } else {
      throw err;
    }
  }

  const { data, storeDomain, cookieHeader, csrfToken } = res;
  const cdnAssetBase = await resolveCdnAssetBase();
  const checkout = normalizeCheckoutPayload(data.checkout, storeDomain, cdnAssetBase);
  const syncedId = checkout?.checkoutId || id;

  logZohoCartDebug("info", `${operation}_ok`, {
    checkoutId: redactId(syncedId),
    lineItems: checkout?.lineItems?.length || 0,
    cookieNames: getCookieNames(cookieHeader || activeSession.zohoCookieHeader),
  });

  return {
    checkout,
    storeDomain,
    sessionUpdates: {
      ...activeSession,
      cartId: syncedId,
      checkoutId: syncedId,
      zohoCookieHeader: cookieHeader || activeSession.zohoCookieHeader || null,
      zohoCsrfToken: csrfToken || activeSession.zohoCsrfToken || null,
    },
  };
}

function updateCheckout(session, explicitCheckoutId, operation, body) {
  return executeCheckoutRequest(
    session,
    explicitCheckoutId,
    operation,
    (id, activeSession) =>
      zohoStorefrontFetch(
        `/storefront/api/v2/checkout/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          useStoreDomainBase: true,
          cookieHeader: activeSession.zohoCookieHeader,
          csrfToken: activeSession.zohoCsrfToken,
          body,
        }
      )
  );
}

/**
 * Loads Zoho Commerce v2 Checkout session via `GET /storefront/api/v2/checkout/editpage`.
 */
export async function getCheckout(session = {}, explicitCheckoutId) {
  return executeCheckoutRequest(
    session,
    explicitCheckoutId,
    "getCheckout",
    (id, activeSession) =>
      zohoStorefrontFetch(
        `/storefront/api/v2/checkout/editpage?checkout_id=${encodeURIComponent(id)}`,
        {
          method: "GET",
          useStoreDomainBase: true,
          cookieHeader: activeSession.zohoCookieHeader,
          csrfToken: activeSession.zohoCsrfToken,
        }
      )
  );
}

/**
 * Saves customer & shipping/billing address onto Zoho Commerce v2 Checkout (`PUT /storefront/api/v2/checkout/{id}`).
 */
export async function saveCheckoutAddress(session = {}, explicitCheckoutId, input) {
  const firstName = String(input.firstName || "").trim();
  const lastName = String(input.lastName || "").trim();
  const email = String(input.email || "").trim();
  const phone = String(input.phone || "").trim();
  const address = String(input.address || "").trim();
  const city = String(input.city || "").trim();
  const state = String(input.state || "").trim();
  const zip = String(input.postalCode || input.zip || "").trim();
  const country = String(input.country || "IN").trim();

  if (!firstName || !email || !phone || !address || !city || !state || !zip) {
    throw new ZohoApiError(
      "Please fill in all required contact and shipping address fields.",
      { status: 400, code: "INVALID_ADDRESS" }
    );
  }

  const attention = `${firstName} ${lastName}`.trim();
  const addrBlock = {
    first_name: firstName,
    last_name: lastName,
    attention,
    address,
    city,
    state,
    zip,
    country,
    phone,
  };

  return updateCheckout(session, explicitCheckoutId, "saveCheckoutAddress", {
    customer: {
      first_name: firstName,
      last_name: lastName,
      email,
      mobile: phone,
      phone,
      billing_address: addrBlock,
      shipping_address: addrBlock,
    },
  });
}

/**
 * Selects a shipping charge ID on Zoho Commerce v2 Checkout (`PUT /storefront/api/v2/checkout/{id}`).
 */
export async function selectShippingMethod(
  session = {},
  explicitCheckoutId,
  shippingChargeId
) {
  if (!shippingChargeId) {
    throw new ZohoApiError("shippingChargeId is required.", {
      status: 400,
      code: "INVALID_INPUT",
    });
  }

  return updateCheckout(session, explicitCheckoutId, "selectShippingMethod", {
    shipping_charge_id: String(shippingChargeId),
  });
}

/**
 * Applies or clears a coupon code on Zoho Commerce Checkout.
 */
export async function applyCheckoutCoupon(
  session = {},
  explicitCheckoutId,
  couponCode = ""
) {
  return updateCheckout(session, explicitCheckoutId, "applyCheckoutCoupon", {
    coupon_code: String(couponCode || "").trim(),
  });
}

/**
 * Selects an online payment method on Zoho Commerce v2 Checkout and returns the direct
 * payment gateway URL (`https://zohosecurepay.in/checkout/...`) — bypassing the Zoho Commerce `/checkout` page.
 */
export async function startDirectPaymentGateway(
  session = {},
  explicitCheckoutId,
  paymentMethod = "card"
) {
  const result = await updateCheckout(
    session,
    explicitCheckoutId,
    "startDirectPaymentGateway",
    { payment_method: String(paymentMethod || "card") }
  );

  if (!result.checkout?.paymentUrl) {
    throw new ZohoApiError(
      "Direct payment gateway URL was not returned. Please ensure address and shipping method are saved.",
      { status: 400, code: "PAYMENT_URL_MISSING" }
    );
  }

  return {
    checkout: result.checkout,
    paymentUrl: result.checkout.paymentUrl,
    sessionUpdates: {
      ...result.sessionUpdates,
      paymentCheckoutId: result.checkout.checkoutId || null,
      checkoutOrderId: null,
    },
  };
}

/**
 * Completes an offline payment order (e.g., Cash on Delivery) via Zoho Commerce v2 Checkout `/complete`.
 */
export async function processOfflinePayment(
  session = {},
  explicitCheckoutId,
  paymentGateway = 1001
) {
  const { id, activeSession } = await resolveActiveCheckoutId(
    session,
    explicitCheckoutId
  );

  let res;
  try {
    res = await zohoStorefrontFetch(
      `/storefront/api/v2/checkout/${encodeURIComponent(id)}/complete`,
      {
        method: "POST",
        useStoreDomainBase: true,
        cookieHeader: activeSession.zohoCookieHeader,
        csrfToken: activeSession.zohoCsrfToken,
        body: { payment_gateway: paymentGateway || 1001 },
      }
    );
  } catch (err) {
    if (isInvalidCartError(err)) {
      logZohoCartDebug("warn", "processOfflinePayment_cart_not_found", {
        checkoutId: redactId(id),
        errorCode: err.code,
      });
      throw makeClearedCartError(err, activeSession);
    }
    throw err;
  }

  const { data, cookieHeader, csrfToken } = res;
  const redirectUrl = data?.data?.redirect_url || data?.redirect_url || null;
  let providerOrderId =
    data?.salesorder?.salesorder_id ||
    data?.salesorder_id ||
    data?.data?.salesorder_id ||
    data?.order_id ||
    null;
  if (!providerOrderId && typeof redirectUrl === "string" && URL.canParse(redirectUrl, "https://example.invalid")) {
    const parsed = new URL(redirectUrl, "https://example.invalid");
    providerOrderId =
      parsed.searchParams.get("orderId") ||
      parsed.searchParams.get("salesorder_id");
  }
  const orderId =
    typeof providerOrderId === "string" || Number.isSafeInteger(providerOrderId)
      ? String(providerOrderId).trim() || null
      : null;

  logZohoCartDebug("info", "processOfflinePayment_ok", {
    checkoutId: redactId(id),
  });

  return {
    orderId,
    sessionUpdates: {
      ...activeSession,
      checkoutId: null,
      cartId: null,
      paymentCheckoutId: null,
      checkoutOrderId: orderId,
      zohoCookieHeader: cookieHeader || activeSession.zohoCookieHeader || null,
      zohoCsrfToken: csrfToken || activeSession.zohoCsrfToken || null,
    },
  };
}

function normalizeVerifiedOrder(raw, orderId) {
  return {
    salesorderId: orderId,
    salesorderNumber: raw.salesorder_number || "",
    status: raw.order_status || raw.status || "",
    paymentStatus: raw.payment_status || raw.paid_status || "",
    total: Number(raw.total ?? 0),
    currencyCode: raw.currency_code || "INR",
  };
}

function doesOrderBelongToSession(raw, requestedId, session) {
  const rawOrderId = String(raw.salesorder_id || raw.order_id || "").trim();
  const rawCheckoutId = String(raw.checkout_id || "").trim();
  return rawOrderId === requestedId && (
    requestedId === session.checkoutOrderId ||
    Boolean(rawCheckoutId && rawCheckoutId === session.paymentCheckoutId)
  );
}

/**
 * Verifies an order server-side against Zoho Commerce (never trusting frontend redirect params alone),
 * bound to verified checkout state on the requesting session.
 */
export async function verifyOrderById(orderId, session = {}) {
  const id = String(orderId || "").trim();
  if (!id) {
    return { verified: false, reason: "MISSING_ORDER_ID", order: null };
  }

  if (id !== session.checkoutOrderId && !session.paymentCheckoutId) {
    return { verified: false, reason: "UNVERIFIED", order: null };
  }

  const config = getConfigStatus();
  if (!config.hasAdminOAuth) {
    return { verified: false, reason: "UNVERIFIED", order: null };
  }

  try {
    const adminData = await zohoAdminFetch(
      `/store/api/v1/salesorders/${encodeURIComponent(id)}`
    );
    const raw = adminData?.salesorder;
    if (!raw || !doesOrderBelongToSession(raw, id, session)) {
      return { verified: false, reason: "UNVERIFIED", order: null };
    }
    return {
      verified: true,
      source: "admin",
      order: normalizeVerifiedOrder(raw, id),
    };
  } catch {
    logZohoCartDebug("error", "verifyOrderById_lookup_failed");
    return { verified: false, reason: "UNVERIFIED", order: null };
  }
}
