import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => mockSearchParams,
}));

const mockAddItem = vi.fn();
const mockRefreshCart = vi.fn();
let mockCartState = {
  isMutating: false,
  addItem: mockAddItem,
  refreshCart: mockRefreshCart,
};

vi.mock("@/components/providers/cart-provider", () => ({
  useCart: () => mockCartState,
}));

import { ProductCard } from "@/components/catalog/product-card";
import { ProductGallery } from "@/components/catalog/product-gallery";
import { ProductDetailClient } from "@/components/catalog/product-detail-client";
import { ProductFilters } from "@/components/catalog/product-filters";
import { ClearCartOnSuccess } from "@/components/checkout/clear-cart-on-success";

describe("ProductCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCartState = {
      isMutating: false,
      addItem: mockAddItem,
      refreshCart: mockRefreshCart,
    };
  });

  it("renders null when product is missing", () => {
    const { container } = render(<ProductCard product={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("quick-adds single-variant in-stock product", async () => {
    const user = userEvent.setup();
    mockAddItem.mockResolvedValueOnce({ ok: true });

    render(
      <ProductCard
        product={{
          productId: "p1",
          name: "Ceramic Bowl",
          categoryName: "Kitchen",
          sellingPrice: 450,
          labelPrice: 600,
          currency: "INR",
          isOutOfStock: false,
          stockAvailable: 10,
          primaryImage: "https://cdn.example.com/bowl.jpg",
          images: [{ url: "https://cdn.example.com/bowl.jpg" }],
          variants: [{ variantId: "v1", isOutOfStock: false }],
        }}
      />
    );

    const addBtn = screen.getByRole("button", { name: /Add to Bag/i });
    await user.click(addBtn);
    expect(mockAddItem).toHaveBeenCalledWith("v1", 1);
  });

  it("renders Select Option for multi-variant and View Details for sold-out products", () => {
    const { rerender } = render(
      <ProductCard
        product={{
          productId: "p2",
          name: "Polo",
          sellingPrice: 800,
          labelPrice: 800,
          isOutOfStock: false,
          variants: [
            { variantId: "v1", isOutOfStock: false },
            { variantId: "v2", isOutOfStock: false },
          ],
        }}
      />
    );
    expect(screen.getByText("2 options")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Select Option" })).toHaveAttribute(
      "href",
      "/products/p2"
    );

    rerender(
      <ProductCard
        product={{
          productId: "p3",
          name: "Sold Item",
          sellingPrice: 800,
          labelPrice: 800,
          isOutOfStock: true,
          variants: [{ variantId: "v3", isOutOfStock: true }],
        }}
      />
    );
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Details" })).toHaveAttribute(
      "href",
      "/products/p3"
    );
  });
});

describe("ProductGallery", () => {
  it("renders empty placeholder when no images exist and switches thumbnails on click", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProductGallery images={[]} title="Watch" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    const onSelect = vi.fn();
    rerender(
      <ProductGallery
        images={[
          { url: "https://img/1.jpg", alt: "Front" },
          { url: "https://img/2.jpg", alt: "Back" },
        ]}
        title="Watch"
        activeImageUrl="https://img/missing.jpg"
        onSelectImage={onSelect}
      />
    );

    // Falls back to first image when activeImageUrl is not found
    expect(screen.getAllByAltText("Front")[0]).toHaveAttribute(
      "src",
      "https://img/1.jpg"
    );
    await user.click(
      screen.getByRole("button", { name: "View image 2 of Watch" })
    );
    expect(onSelect).toHaveBeenCalledWith("https://img/2.jpg");
  });
});

describe("ProductDetailClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleProduct = {
    productId: "p10",
    name: "Merino Crewneck",
    categoryName: "Knitwear",
    shortDescription: "Soft merino wool sweater.",
    descriptionText: "100% Australian merino wool.",
    sellingPrice: 2000,
    labelPrice: 2500,
    currency: "INR",
    isOutOfStock: false,
    isReturnable: true,
    images: [{ id: "pimg", url: "https://img/p.jpg" }],
    variants: [
      {
        variantId: "v_navy_m",
        sku: "MCN-NVY-M",
        sellingPrice: 2000,
        labelPrice: 2500,
        stockAvailable: 3,
        isOutOfStock: false,
        options: [
          { name: "Color", value: "Navy", colorCode: "#001f3f" },
          { name: "Size", value: "M" },
        ],
        images: [{ id: "vimg1", url: "https://img/navy.jpg" }],
      },
      {
        variantId: "v_navy_l",
        sku: "MCN-NVY-L",
        sellingPrice: 2200,
        labelPrice: 2500,
        stockAvailable: 0,
        isOutOfStock: true,
        options: [
          { name: "Color", value: "Navy", colorCode: "#001f3f" },
          { name: "Size", value: "L" },
        ],
        images: [],
      },
    ],
  };

  it("handles variant selection, quantity clamping to stock, and add-to-bag errors", async () => {
    const user = userEvent.setup();
    mockAddItem.mockResolvedValueOnce({ ok: false, error: "Limit reached" });

    render(<ProductDetailClient product={sampleProduct} />);

    expect(screen.getByText("MCN-NVY-M")).toBeInTheDocument();
    expect(screen.getByText("Eligible for returns")).toBeInTheDocument();

    // Increase quantity up to stockAvailable (3)
    const incBtn = screen.getByRole("button", { name: "Increase quantity" });
    await user.click(incBtn);
    await user.click(incBtn);
    expect(incBtn).toBeDisabled();

    // Add to bag surfaces error feedback
    await user.click(screen.getByRole("button", { name: /Add to Bag/i }));
    expect(await screen.findByText("Limit reached")).toBeInTheDocument();

    // Switch to out-of-stock variant L
    await user.click(screen.getByRole("button", { name: "L" }));
    expect(screen.getByText("MCN-NVY-L")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sold Out" })).toBeDisabled();
  });

  it("supports fallback variant selector when variants lack optionGroups", async () => {
    const user = userEvent.setup();
    mockAddItem.mockResolvedValueOnce({ ok: true });

    render(
      <ProductDetailClient
        product={{
          productId: "p11",
          name: "Gift Box",
          sellingPrice: 500,
          labelPrice: 500,
          currency: "INR",
          variants: [
            { variantId: "vb1", name: "Small Box", stockAvailable: 5, isOutOfStock: false, options: [] },
            { variantId: "vb2", name: "Large Box", stockAvailable: 5, isOutOfStock: false, options: [] },
          ],
        }}
      />
    );

    await user.click(screen.getByRole("button", { name: "Large Box" }));
    await user.click(screen.getByRole("button", { name: /Add to Bag/i }));
    expect(mockAddItem).toHaveBeenCalledWith("vb2", 1);
  });
});

describe("ProductFilters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
  });

  it("toggles In Stock Only, applies min/max price while clearing page, and resets filters preserving q", async () => {
    const user = userEvent.setup();
    mockSearchParams = new URLSearchParams("q=linen&page=3&sort=price_asc");

    render(
      <ProductFilters
        categories={[{ categoryId: "c1", name: "Shirts" }]}
        basePath="/products"
      />
    );

    await user.click(screen.getByRole("button", { name: "In Stock Only" }));
    expect(mockPush).toHaveBeenLastCalledWith(
      "/products?q=linen&sort=price_asc&inStockOnly=true"
    );

    await user.type(screen.getByLabelText("Minimum price"), "500");
    await user.type(screen.getByLabelText("Maximum price"), "2000");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(mockPush).toHaveBeenLastCalledWith(
      "/products?q=linen&sort=price_asc&minPrice=500&maxPrice=2000"
    );

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(mockPush).toHaveBeenLastCalledWith("/products?q=linen");
  });

  it("syncs price inputs when URL searchParams change and swaps inverted min/max", async () => {
    const user = userEvent.setup();
    mockSearchParams = new URLSearchParams("minPrice=100&maxPrice=500");

    const { rerender } = render(<ProductFilters basePath="/products" />);
    expect(screen.getByLabelText("Minimum price")).toHaveValue(100);
    expect(screen.getByLabelText("Maximum price")).toHaveValue(500);

    // Simulate external navigation clearing filters
    mockSearchParams = new URLSearchParams();
    rerender(<ProductFilters basePath="/products" />);
    expect(screen.getByLabelText("Minimum price")).toHaveValue(null);
    expect(screen.getByLabelText("Maximum price")).toHaveValue(null);

    // Inverted min/max automatically swaps
    await user.type(screen.getByLabelText("Minimum price"), "900");
    await user.type(screen.getByLabelText("Maximum price"), "200");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(mockPush).toHaveBeenLastCalledWith(
      "/products?minPrice=200&maxPrice=900"
    );
  });
});

describe("ClearCartOnSuccess", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("does nothing when orderId or verified is falsy", () => {
    global.fetch = vi.fn();
    render(<ClearCartOnSuccess orderId="so1" verified={false} />);
    render(<ClearCartOnSuccess orderId="" verified={true} />);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockRefreshCart).not.toHaveBeenCalled();
  });

  it("calls verify-order and refreshCart when orderId and verified are truthy", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: true });
    render(<ClearCartOnSuccess orderId="so 123" verified={true} />);

    await waitFor(() => expect(mockRefreshCart).toHaveBeenCalledTimes(1));
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/checkout/verify-order?orderId=so%20123",
      { cache: "no-store" }
    );
  });
});
