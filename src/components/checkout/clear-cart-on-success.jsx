"use client";

import * as React from "react";
import { useCart } from "@/components/providers/cart-provider";

/**
 * Clears any completed cart/checkout session state once an order is verified,
 * then syncs the React CartProvider state with the backend.
 */
export function ClearCartOnSuccess({ orderId, verified }) {
  const { refreshCart } = useCart();

  React.useEffect(() => {
    if (!orderId || !verified) return;
    let cancelled = false;
    (async () => {
      try {
        await fetch(
          `/api/checkout/verify-order?orderId=${encodeURIComponent(orderId)}`,
          { cache: "no-store" }
        );
      } catch {
        // Ignore network errors; refreshCart will still sync current state.
      } finally {
        if (!cancelled) {
          await refreshCart();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId, verified, refreshCart]);

  return null;
}
