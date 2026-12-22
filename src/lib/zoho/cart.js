import { getConfigStatus, getServerEnv } from "@/lib/env";
import {
  getCookieNames,
  isInvalidCartError,
  logZohoCartDebug,
  redactId,
  resolveCdnAssetBase,
  resolveStoreDomain,
  zohoAdminFetch,
  zohoStorefrontFetch,
  ZohoApiError,
} from "@/lib/zoho/client";
import { normalizeCart, normalizeVariant } from "@/lib/zoho/normalize";

function stripZcidCookie(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== "string") return "";
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !/^zcid=/i.test(part))
    .join("; ");
}

function buildCartSessionUpdates(
  session = {},
  { cartId = null, cookieHeader = null, csrfToken = null, forceResetCheckout = false } = {}
) {
  const nextCartId = cartId || null;
  const nextCheckoutId =
    !forceResetCheckout && nextCartId && session.checkoutId === nextCartId
      ? session.checkoutId
      : null;

  return {
    ...session,
    cartId: nextCartId,
    checkoutId: nextCheckoutId,
    zohoCookieHeader: cookieHeader || session.zohoCookieHeader || null,
    zohoCsrfToken: csrfToken || session.zohoCsrfToken || null,
  };
}

function attachClearedSession(error, session, { cookieHeader, csrfToken } = {}) {
  const clearedSession = buildCartSessionUpdates(session, {
    cartId: null,
    cookieHeader: cookieHeader || session.zohoCookieHeader || null,
    csrfToken: csrfToken || session.zohoCsrfToken || null,
    forceResetCheckout: true,
  });
  if (error instanceof ZohoApiError) {
    error.clearedSession = clearedSession;
    return error;
  }
  return new ZohoApiError(error?.message || "Cart does not exist.", {
    status: Number(error?.status) || 400,
    code: String(error?.code || "253916"),
    clearedSession,
  });
}

async function validateVariantAvailability(variantId, requestedQty) {
  const config = getConfigStatus();
  if (!config.hasAdminOAuth) {
    return;
  }

  try {
    const data = await zohoAdminFetch(
      `/store/api/v1/variants/${encodeURIComponent(variantId)}`
    );
    const raw = data?.variant || data?.item;
    if (!raw) return;

    const variant = normalizeVariant(raw);
    if (variant.isOutOfStock) {
      throw new ZohoApiError("This item is currently out of stock.", {
        status: 400,
        code: "OUT_OF_STOCK",
      });
    }
    if (
      variant.stockAvailable !== null &&
      requestedQty > variant.stockAvailable
    ) {
      throw new ZohoApiError(
        `Only ${variant.stockAvailable} unit(s) available in stock.`,
        { status: 400, code: "INSUFFICIENT_STOCK" }
      );
    }
  } catch (err) {
    if (err instanceof ZohoApiError && (err.code === "OUT_OF_STOCK" || err.code === "INSUFFICIENT_STOCK")) {
      throw err;
    }
    // If Admin variant lookup is unavailable for this store item, let Zoho Storefront Cart API enforce stock.
  }
}

export async function getCart(session = {}) {
  const env = getServerEnv();
  const config = getConfigStatus();

  if (!config.hasStorefrontDomain && !config.hasAdminOAuth) {
    return {
      cart: normalizeCart(null, { currency: env.currency }),
      sessionUpdates: null,
      storeDomain: null,
    };
  }

  const fetchCartFromZoho = async (cartId, cookieHeader, csrfToken) => {
    const query = cartId ? `?cart_id=${encodeURIComponent(cartId)}` : "";
    return Promise.all([
      zohoStorefrontFetch(`/storefront/api/v1/cart${query}`, {
        method: "GET",
        cookieHeader,
        csrfToken,
      }),
      resolveCdnAssetBase(),
    ]);
  };

  let responseTuple;
  try {
    responseTuple = await fetchCartFromZoho(
      session.cartId,
      session.zohoCookieHeader,
      session.zohoCsrfToken
    );
  } catch (err) {
    if (session.cartId && isInvalidCartError(err)) {
      logZohoCartDebug("warn", "getCart_stale_cart_rejected", {
        staleCartId: redactId(session.cartId),
        errorCode: err.code,
        cookieNames: getCookieNames(session.zohoCookieHeader),
      });
      responseTuple = await fetchCartFromZoho(
        null,
        stripZcidCookie(session.zohoCookieHeader),
        session.zohoCsrfToken
      );
      const [{ data, storeDomain, cookieHeader, csrfToken }, cdnAssetBase] = responseTuple;
      const cart = normalizeCart(data?.payload || {}, {
        storeDomain,
        cdnAssetBase,
        currency: env.currency,
      });
      return {
        cart,
        storeDomain,
        sessionUpdates: buildCartSessionUpdates(session, {
          cartId: cart.cartId,
          cookieHeader,
          csrfToken,
          forceResetCheckout: true,
        }),
      };
    }
    throw err;
  }

  const [{ data, storeDomain, cookieHeader, csrfToken }, cdnAssetBase] = responseTuple;
  const payloadCode = String(data?.payload?.code || "").trim();
  const hasPayloadError = /^\d+$/.test(payloadCode) && payloadCode !== "0";

  const cart = normalizeCart(data?.payload || {}, {
    storeDomain,
    cdnAssetBase,
    currency: env.currency,
  });

  if (session.cartId && (!cart.cartId || hasPayloadError)) {
    logZohoCartDebug("warn", "getCart_stale_cart_cleared", {
      previousCartId: redactId(session.cartId),
      payloadCode: payloadCode || null,
      cookieNames: getCookieNames(cookieHeader || session.zohoCookieHeader),
    });
  } else {
    logZohoCartDebug("info", "getCart_ok", {
      cartId: redactId(cart.cartId),
      itemCount: cart.items.length,
      cookieNames: getCookieNames(cookieHeader || session.zohoCookieHeader),
    });
  }

  const resolvedCartId = hasPayloadError ? null : cart.cartId;

  return {
    cart: hasPayloadError ? normalizeCart(null, { currency: env.currency }) : cart,
    storeDomain,
    sessionUpdates: buildCartSessionUpdates(session, {
      cartId: resolvedCartId,
      cookieHeader,
      csrfToken,
      forceResetCheckout: !resolvedCartId || resolvedCartId !== session.cartId,
    }),
  };
}

export async function addToCart(
  session = {},
  { productVariantId, quantity = 1, customFields = [] }
) {
  const env = getServerEnv();
  const variantId = String(productVariantId || "").trim();
  const qty = Number(quantity);

  if (!variantId) {
    throw new ZohoApiError("productVariantId is required.", {
      status: 400,
      code: "INVALID_INPUT",
    });
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
    throw new ZohoApiError("Quantity must be an integer between 1 and 99.", {
      status: 400,
      code: "INVALID_QUANTITY",
    });
  }

  await validateVariantAvailability(variantId, qty);

  const executeAdd = async (cartIdToUse, cookieHeaderToUse) => {
    const payloadBody = {
      product_variant_id: variantId,
      quantity: String(qty),
    };
    if (cartIdToUse) {
      payloadBody.cart_id = cartIdToUse;
    }
    if (Array.isArray(customFields) && customFields.length > 0) {
      payloadBody.custom_fields = customFields;
    }

    return Promise.all([
      zohoStorefrontFetch("/storefront/api/v1/cart", {
        method: "POST",
        cookieHeader: cookieHeaderToUse,
        csrfToken: session.zohoCsrfToken,
        body: payloadBody,
      }),
      resolveCdnAssetBase(),
    ]);
  };

  let responseTuple;
  let recoveredFromStale = false;
  try {
    responseTuple = await executeAdd(session.cartId, session.zohoCookieHeader);
  } catch (err) {
    if (session.cartId && isInvalidCartError(err)) {
      logZohoCartDebug("warn", "addToCart_stale_cart_retry", {
        staleCartId: redactId(session.cartId),
        errorCode: err.code,
        variantId,
      });
      recoveredFromStale = true;
      responseTuple = await executeAdd(null, stripZcidCookie(session.zohoCookieHeader));
    } else {
      throw isInvalidCartError(err) ? attachClearedSession(err, session) : err;
    }
  }

  const [{ data, storeDomain, cookieHeader, csrfToken }, cdnAssetBase] = responseTuple;

  const cart = normalizeCart(data?.payload || {}, {
    storeDomain,
    cdnAssetBase,
    currency: env.currency,
  });

  logZohoCartDebug("info", "addToCart_ok", {
    previousCartId: redactId(session.cartId),
    cartId: redactId(cart.cartId),
    recoveredFromStale,
    itemCount: cart.items.length,
    cookieNames: getCookieNames(cookieHeader || session.zohoCookieHeader),
  });

  return {
    cart,
    message: data?.payload?.message || "Item added to cart.",
    sessionUpdates: buildCartSessionUpdates(session, {
      cartId: cart.cartId,
      cookieHeader,
      csrfToken,
      forceResetCheckout: recoveredFromStale || cart.cartId !== session.cartId,
    }),
  };
}

export async function updateCartItem(
  session = {},
  { productVariantId, quantity }
) {
  const env = getServerEnv();
  const variantId = String(productVariantId || "").trim();
  const qty = Number(quantity);

  if (!variantId) {
    throw new ZohoApiError("productVariantId is required.", {
      status: 400,
      code: "INVALID_INPUT",
    });
  }
  if (!Number.isInteger(qty) || qty < 0 || qty > 99) {
    throw new ZohoApiError("Quantity must be an integer between 0 and 99.", {
      status: 400,
      code: "INVALID_QUANTITY",
    });
  }

  if (qty === 0) {
    return removeCartItem(session, { productVariantId: variantId });
  }

  await validateVariantAvailability(variantId, qty);

  let activeSession = session;
  if (!activeSession.cartId) {
    const existing = await getCart(activeSession);
    activeSession = existing.sessionUpdates || activeSession;
    if (!activeSession.cartId) {
      return addToCart(activeSession, { productVariantId: variantId, quantity: qty });
    }
  }

  const payloadBody = {
    product_variant_id: variantId,
    quantity: String(qty),
    cart_id: activeSession.cartId,
  };

  let responseTuple;
  try {
    responseTuple = await Promise.all([
      zohoStorefrontFetch("/storefront/api/v1/cart", {
        method: "PUT",
        cookieHeader: activeSession.zohoCookieHeader,
        csrfToken: activeSession.zohoCsrfToken,
        body: payloadBody,
      }),
      resolveCdnAssetBase(),
    ]);
  } catch (err) {
    if (isInvalidCartError(err)) {
      logZohoCartDebug("warn", "updateCartItem_stale_cart", {
        cartId: redactId(activeSession.cartId),
        errorCode: err.code,
        variantId,
      });
      throw attachClearedSession(err, activeSession);
    }
    throw err;
  }

  const [{ data, storeDomain, cookieHeader, csrfToken }, cdnAssetBase] = responseTuple;

  const cart = normalizeCart(data?.payload || {}, {
    storeDomain,
    cdnAssetBase,
    currency: env.currency,
  });

  logZohoCartDebug("info", "updateCartItem_ok", {
    cartId: redactId(cart.cartId),
    variantId,
    qty,
    itemCount: cart.items.length,
  });

  return {
    cart,
    message: data?.payload?.message || "Cart updated.",
    sessionUpdates: buildCartSessionUpdates(activeSession, {
      cartId: cart.cartId,
      cookieHeader,
      csrfToken,
      forceResetCheckout: cart.cartId !== activeSession.cartId,
    }),
  };
}

export async function removeCartItem(session = {}, { productVariantId }) {
  const env = getServerEnv();
  const variantId = String(productVariantId || "").trim();

  if (!variantId) {
    throw new ZohoApiError("productVariantId is required.", {
      status: 400,
      code: "INVALID_INPUT",
    });
  }

  let activeSession = session;
  if (!activeSession.cartId) {
    const existing = await getCart(activeSession);
    activeSession = existing.sessionUpdates || activeSession;
    if (!activeSession.cartId) {
      return {
        cart: existing.cart,
        message: "Cart is already empty.",
        sessionUpdates: activeSession,
      };
    }
  }

  const params = new URLSearchParams({
    product_variant_id: variantId,
    cart_id: activeSession.cartId,
  });

  let delResult;
  try {
    delResult = await zohoStorefrontFetch(
      `/storefront/api/v1/cart?${params.toString()}`,
      {
        method: "DELETE",
        cookieHeader: activeSession.zohoCookieHeader,
        csrfToken: activeSession.zohoCsrfToken,
      }
    );
  } catch (err) {
    if (isInvalidCartError(err)) {
      logZohoCartDebug("warn", "removeCartItem_stale_cart_cleared", {
        cartId: redactId(activeSession.cartId),
        errorCode: err.code,
        variantId,
      });
      return {
        cart: normalizeCart(null, { currency: env.currency }),
        message: "Cart cleared.",
        sessionUpdates: buildCartSessionUpdates(activeSession, {
          cartId: null,
          forceResetCheckout: true,
        }),
      };
    }
    throw err;
  }

  const { data, cookieHeader, csrfToken } = delResult;

  const nextSession = {
    ...activeSession,
    zohoCookieHeader: cookieHeader || activeSession.zohoCookieHeader || null,
    zohoCsrfToken: csrfToken || activeSession.zohoCsrfToken || null,
  };

  // Zoho's DELETE response returns a status message without line_items, so re-fetch the cart.
  const refreshed = await getCart(nextSession);

  logZohoCartDebug("info", "removeCartItem_ok", {
    cartId: redactId(refreshed.cart?.cartId),
    variantId,
    remainingItems: refreshed.cart?.items?.length || 0,
  });

  return {
    cart: refreshed.cart,
    message: data?.payload?.message || "Item removed from cart.",
    sessionUpdates: buildCartSessionUpdates(nextSession, {
      cartId: refreshed.cart?.cartId || null,
      cookieHeader: refreshed.sessionUpdates?.zohoCookieHeader || nextSession.zohoCookieHeader,
      csrfToken: refreshed.sessionUpdates?.zohoCsrfToken || nextSession.zohoCsrfToken,
      forceResetCheckout: (refreshed.cart?.items?.length || 0) === 0,
    }),
  };
}
