"use client";

import * as React from "react";
import { parseJsonResponse } from "@/lib/format";

const CartContext = React.createContext(null);

const EMPTY_CART = {
  cartId: null,
  count: 0,
  currency: "INR",
  symbol: "₹",
  subTotal: 0,
  totalPrice: 0,
  checkoutUrl: "/checkout",
  items: [],
};

export function CartProvider({ children }) {
  const [cart, setCart] = React.useState(EMPTY_CART);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isMutating, setIsMutating] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  // Serialize all /api/cart requests so concurrent calls cannot race on zc_store_session cookies.
  const queueRef = React.useRef(Promise.resolve());
  const enqueue = React.useCallback((task) => {
    const next = queueRef.current.then(task, task);
    queueRef.current = next.catch(() => {});
    return next;
  }, []);

  const syncCartState = React.useCallback((data) => {
    if (data?.cart) setCart(data.cart);
  }, []);

  const refreshCart = React.useCallback(
    () =>
      enqueue(async () => {
        setIsLoading(true);
        setError(null);
        try {
          const res = await fetch("/api/cart", { cache: "no-store" });
          const data = await parseJsonResponse(res);
          if (!res.ok) {
            if (!data?.error?.isConfigError) {
              setError(
                data?.error?.message ||
                  `Unable to load cart (HTTP ${res.status}).`
              );
            }
            return;
          }
          syncCartState(data);
        } catch {
          setError("Network error while loading your cart.");
        } finally {
          setIsLoading(false);
        }
      }),
    [enqueue, syncCartState]
  );

  React.useEffect(() => {
    let cancelled = false;
    enqueue(async () => {
      try {
        const res = await fetch("/api/cart", { cache: "no-store" });
        const data = await parseJsonResponse(res);
        if (cancelled) return;
        if (!res.ok) {
          if (!data?.error?.isConfigError) {
            setError(
              data?.error?.message ||
                `Unable to load cart (HTTP ${res.status}).`
            );
          }
          return;
        }
        syncCartState(data);
      } catch {
        if (!cancelled) {
          setError("Network error while loading your cart.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enqueue, syncCartState]);

  const mutateCart = React.useCallback(
    (method, payload, { openDrawer = false } = {}) =>
      enqueue(async () => {
        setIsMutating(true);
        setError(null);
        try {
          const res = await fetch("/api/cart", {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await parseJsonResponse(res);
          if (!res.ok) {
            const msg =
              data?.error?.message ||
              `Could not update cart (HTTP ${res.status}).`;
            if (String(data?.error?.code || "") === "253916") {
              setCart(EMPTY_CART);
            }
            setError(msg);
            return { ok: false, error: msg, code: data?.error?.code };
          }
          syncCartState(data);
          if (openDrawer) setDrawerOpen(true);
          return { ok: true, ...data };
        } catch {
          const msg = "Network error while updating your cart.";
          setError(msg);
          return { ok: false, error: msg };
        } finally {
          setIsMutating(false);
        }
      }),
    [enqueue, syncCartState]
  );

  const addItem = React.useCallback(
    (productVariantId, quantity = 1, customFields = []) =>
      mutateCart(
        "POST",
        { productVariantId, quantity, customFields },
        { openDrawer: true }
      ),
    [mutateCart]
  );

  const updateQuantity = React.useCallback(
    (productVariantId, quantity) =>
      mutateCart("PUT", { productVariantId, quantity }),
    [mutateCart]
  );

  const removeItem = React.useCallback(
    (productVariantId) =>
      mutateCart("DELETE", { productVariantId }),
    [mutateCart]
  );

  const value = React.useMemo(
    () => ({
      cart,
      isLoading,
      isMutating,
      error,
      setError,
      drawerOpen,
      setDrawerOpen,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
    }),
    [
      cart,
      isLoading,
      isMutating,
      error,
      drawerOpen,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = React.useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}
