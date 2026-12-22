import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/",
}));

const mockRefreshCart = vi.fn();
const mockUpdateQuantity = vi.fn();
const mockRemoveItem = vi.fn();
const mockSetDrawerOpen = vi.fn();

let mockCartContext = {
  cart: {
    cartId: "c1",
    count: 1,
    currency: "INR",
    subTotal: 500,
    totalPrice: 500,
    items: [],
  },
  isLoading: false,
  isMutating: false,
  error: null,
  refreshCart: mockRefreshCart,
  updateQuantity: mockUpdateQuantity,
  removeItem: mockRemoveItem,
  setDrawerOpen: mockSetDrawerOpen,
};

vi.mock("@/components/providers/cart-provider", () => ({
  useCart: () => mockCartContext,
}));

import { Header } from "@/components/layout/header";
import CartPage from "@/app/cart/page";
import CheckoutPage from "@/app/checkout/page";

describe("Header", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCartContext.cart.count = 3;
  });

  it("opens bag drawer and routes search queries", async () => {
    const user = userEvent.setup();
    render(<Header storeTitle="Zoho Demo" />);

    await user.click(
      screen.getByRole("button", { name: "Open shopping bag (3 items)" })
    );
    expect(mockSetDrawerOpen).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole("button", { name: "Search catalog" }));
    await user.type(screen.getByPlaceholderText("Search products..."), "linen shirt");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(mockPush).toHaveBeenCalledWith("/search?q=linen%20shirt");
  });
});

describe("CartPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state when bag is empty and item controls when populated", async () => {
    const user = userEvent.setup();
    mockCartContext = {
      ...mockCartContext,
      isLoading: false,
      cart: { cartId: null, count: 0, currency: "INR", subTotal: 0, totalPrice: 0, items: [] },
    };

    const { rerender } = render(<CartPage />);
    expect(screen.getByText("Your bag is empty")).toBeInTheDocument();

    mockCartContext = {
      ...mockCartContext,
      cart: {
        cartId: "c1",
        count: 2,
        currency: "INR",
        subTotal: 1000,
        totalPrice: 1000,
        items: [
          {
            variantId: "v1",
            productId: "p1",
            name: "Stone Mug",
            sku: "MUG-1",
            quantity: 2,
            sellingPrice: 500,
            totalPrice: 1000,
            stockAvailable: 2,
          },
        ],
      },
    };
    rerender(<CartPage />);
    expect(screen.getByText("Stone Mug")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Increase quantity" })
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Decrease quantity" }));
    expect(mockUpdateQuantity).toHaveBeenCalledWith("v1", 1);

    await user.click(screen.getByRole("button", { name: "Remove Stone Mug" }));
    expect(mockRemoveItem).toHaveBeenCalledWith("v1");
  });
});

describe("CheckoutPage", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCartContext = {
      ...mockCartContext,
      isLoading: false,
      cart: {
        cartId: "c1",
        count: 1,
        currency: "INR",
        subTotal: 1000,
        totalPrice: 1000,
        items: [{ variantId: "v1", name: "Tee", quantity: 1, totalPrice: 1000 }],
      },
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("displays couponError, merges eligible offlineMethods, and completes COD checkout", async () => {
    const user = userEvent.setup();
    global.fetch = vi
      .fn()
      // Initial GET /api/checkout
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            checkout: {
              checkoutId: "chk_1",
              currencyCode: "INR",
              subTotal: 1000,
              total: 1000,
              shippingAddressAvailable: true,
              selectedShippingChargeId: "ship_1",
              shippingOptions: [
                { shippingChargeId: "ship_1", name: "Standard", shippingCharge: 0 },
              ],
              paymentMethods: [
                { name: "card", label: "Card", isOffline: false },
              ],
              isOfflinePaymentEligible: true,
              offlineMethods: [{ mode: 1001, paymentMode: "cod", label: "Cash on Delivery" }],
              lineItems: [
                { lineItemId: "li1", name: "Tee", quantity: 1, itemTotal: 1000 },
              ],
            },
          }),
          { status: 200 }
        )
      )
      // POST /api/checkout/coupon -> returns couponError inside checkout payload
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            checkout: {
              checkoutId: "chk_1",
              currencyCode: "INR",
              subTotal: 1000,
              total: 1000,
              couponError: "Coupon EXPIRED is no longer valid.",
              shippingAddressAvailable: true,
              selectedShippingChargeId: "ship_1",
              shippingOptions: [
                { shippingChargeId: "ship_1", name: "Standard", shippingCharge: 0 },
              ],
              paymentMethods: [
                { name: "card", label: "Card", isOffline: false },
              ],
              isOfflinePaymentEligible: true,
              offlineMethods: [{ mode: 1001, paymentMode: "cod", label: "Cash on Delivery" }],
              lineItems: [
                { lineItemId: "li1", name: "Tee", quantity: 1, itemTotal: 1000 },
              ],
            },
          }),
          { status: 200 }
        )
      )
      // POST /api/checkout/offline
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            orderId: "so_999",
          }),
          { status: 200 }
        )
      );

    render(<CheckoutPage />);

    // Offline method merged from offlineMethods
    const codBtn = await screen.findByRole("button", {
      name: /Cash on Delivery/i,
    });

    await user.type(
      screen.getByPlaceholderText("Discount coupon code (optional)"),
      "EXPIRED"
    );
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("Coupon EXPIRED is no longer valid.")
    ).toBeInTheDocument();

    await user.click(codBtn);
    await user.click(screen.getByRole("button", { name: /Place Order/i }));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        "/checkout/success?orderId=so_999"
      )
    );
    expect(mockRefreshCart).toHaveBeenCalled();
  });

  it("surfaces HTTP error on non-JSON 502 response during checkout init", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("<html>502</html>", { status: 502 }));

    render(<CheckoutPage />);
    expect(
      await screen.findByText("Could not initialize checkout session (HTTP 502).")
    ).toBeInTheDocument();
  });
});
