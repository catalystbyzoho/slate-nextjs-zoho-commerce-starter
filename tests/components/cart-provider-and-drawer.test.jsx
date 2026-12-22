import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider, useCart } from "@/components/providers/cart-provider";
import { CartDrawer } from "@/components/cart/cart-drawer";

function CartHarness() {
  const {
    cart,
    isLoading,
    isMutating,
    error,
    drawerOpen,
    setDrawerOpen,
    addItem,
    updateQuantity,
    removeItem,
    refreshCart,
  } = useCart();

  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="mutating">{String(isMutating)}</span>
      <span data-testid="count">{cart.count}</span>
      <span data-testid="drawer">{String(drawerOpen)}</span>
      <span data-testid="error">{error || ""}</span>
      <button onClick={() => addItem("v1", 1)}>Add V1</button>
      <button onClick={() => updateQuantity("v1", 2)}>Update V1</button>
      <button onClick={() => removeItem("v1")}>Remove V1</button>
      <button onClick={() => refreshCart()}>Refresh</button>
      <button onClick={() => setDrawerOpen(true)}>Open Drawer</button>
    </div>
  );
}

describe("CartProvider and CartDrawer", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("throws when useCart is used outside CartProvider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<CartHarness />)).toThrow(
      "useCart must be used within CartProvider"
    );
    spy.mockRestore();
  });

  it("loads initial cart, suppresses config errors, and handles add/update/remove/stale-cart reset", async () => {
    const user = userEvent.setup();
    global.fetch = vi
      .fn()
      // Initial GET /api/cart -> config error suppressed silently
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { message: "Not configured", isConfigError: true },
        }),
      })
      // POST addItem -> succeeds and opens drawer
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cart: {
            cartId: "c1",
            count: 1,
            currency: "INR",
            subTotal: 500,
            items: [
              {
                variantId: "v1",
                productId: "p1",
                name: "Coffee Mug",
                sku: "MUG-1",
                quantity: 1,
                totalPrice: 500,
                stockAvailable: 2,
                maximumOrderQuantity: 5,
              },
            ],
          },
        }),
      })
      // PUT updateQuantity -> error 253916 resets cart to empty
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { message: "Cart expired", code: "253916" },
        }),
      });

    render(
      <CartProvider>
        <CartHarness />
      </CartProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("loading")).toHaveTextContent("false")
    );
    expect(screen.getByTestId("error")).toHaveTextContent("");
    expect(screen.getByTestId("count")).toHaveTextContent("0");

    await user.click(screen.getByRole("button", { name: "Add V1" }));
    await waitFor(() =>
      expect(screen.getByTestId("count")).toHaveTextContent("1")
    );
    expect(screen.getByTestId("drawer")).toHaveTextContent("true");

    await user.click(screen.getByRole("button", { name: "Update V1" }));
    await waitFor(() =>
      expect(screen.getByTestId("count")).toHaveTextContent("0")
    );
    expect(screen.getByTestId("error")).toHaveTextContent("Cart expired");
  });

  it("serializes concurrent cart mutations so cookies cannot race", async () => {
    const callOrder = [];
    let resolveFirst;
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cart: { cartId: "c1", count: 0, items: [], currency: "INR", subTotal: 0 },
        }),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            callOrder.push("post-start");
            resolveFirst = () => {
              callOrder.push("post-end");
              resolve({
                ok: true,
                json: async () => ({
                  cart: { cartId: "c1", count: 1, items: [], currency: "INR", subTotal: 100 },
                }),
              });
            };
          })
      )
      .mockImplementationOnce(async () => {
        callOrder.push("put-start");
        return {
          ok: true,
          json: async () => ({
            cart: { cartId: "c1", count: 2, items: [], currency: "INR", subTotal: 200 },
          }),
        };
      });

    const { result } = renderHook(() => useCart(), {
      wrapper: ({ children }) => <CartProvider>{children}</CartProvider>,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let p1;
    let p2;
    await act(async () => {
      p1 = result.current.addItem("v1", 1);
      p2 = result.current.updateQuantity("v1", 2);
      // Second request should NOT have started before first resolves
      await Promise.resolve();
      expect(callOrder).toEqual(["post-start"]);
      resolveFirst();
      await Promise.all([p1, p2]);
    });

    expect(callOrder).toEqual(["post-start", "post-end", "put-start"]);
    expect(result.current.cart.count).toBe(2);
  });

  it("CartDrawer displays items, disables + at stock limit, updates/removes items, and dismisses errors", async () => {
    const user = userEvent.setup();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cart: {
            cartId: "c1",
            count: 2,
            currency: "INR",
            subTotal: 1000,
            items: [
              {
                variantId: "v1",
                productId: "p1",
                name: "Linen Shirt",
                sku: "SHIRT-1",
                quantity: 2,
                totalPrice: 1000,
                stockAvailable: 2,
                maximumOrderQuantity: 5,
              },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { message: "Update failed" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cart: { cartId: "c1", count: 0, currency: "INR", subTotal: 0, items: [] },
        }),
      });

    render(
      <CartProvider>
        <CartHarness />
        <CartDrawer />
      </CartProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("loading")).toHaveTextContent("false")
    );
    await user.click(screen.getByRole("button", { name: "Open Drawer" }));

    expect(screen.getByText("Shopping Bag")).toBeInTheDocument();
    expect(screen.getByText("Linen Shirt")).toBeInTheDocument();
    expect(screen.getByText("SKU: SHIRT-1")).toBeInTheDocument();

    // At stockAvailable=2, Increase button is disabled
    expect(
      screen.getByRole("button", { name: "Increase quantity" })
    ).toBeDisabled();

    // Decrease triggers PUT which fails and shows dismissible alert
    await user.click(screen.getByRole("button", { name: "Decrease quantity" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Update failed");
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Remove item empties bag and renders empty state
    await user.click(screen.getByRole("button", { name: "Remove Linen Shirt" }));
    expect(await screen.findByText("Your bag is empty")).toBeInTheDocument();
  });

  it("surfaces HTTP status fallback when server returns non-JSON 502 HTML", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response("<html>502 Bad Gateway</html>", { status: 502 })
    );

    render(
      <CartProvider>
        <CartHarness />
      </CartProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("loading")).toHaveTextContent("false")
    );
    expect(screen.getByTestId("error")).toHaveTextContent(
      "Unable to load cart (HTTP 502)."
    );
  });
});
