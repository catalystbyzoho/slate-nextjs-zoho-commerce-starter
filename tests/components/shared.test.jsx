import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PriceDisplay } from "@/components/shared/price-display";
import { StockBadge } from "@/components/shared/stock-badge";
import {
  EmptyState,
  ProductGridSkeleton,
  StorefrontError,
} from "@/components/shared/state-views";

describe("PriceDisplay", () => {
  it("renders selling price without discount when labelPrice <= sellingPrice", () => {
    const { container } = render(
      <PriceDisplay sellingPrice={999} labelPrice={999} size="lg" />
    );
    expect(container.textContent).toContain("999");
    expect(screen.queryByText(/% off/i)).not.toBeInTheDocument();
  });

  it("renders strikethrough label price and % off badge on lg size", () => {
    render(<PriceDisplay sellingPrice={750} labelPrice={1000} size="lg" />);
    expect(screen.getByText("25% off")).toBeInTheDocument();
  });

  it("hides % off badge on sm/md sizes while keeping strikethrough price", () => {
    const { container } = render(
      <PriceDisplay sellingPrice={500} labelPrice={1000} size="sm" />
    );
    expect(screen.queryByText(/% off/i)).not.toBeInTheDocument();
    expect(container.querySelector(".line-through")).toBeInTheDocument();
  });
});

describe("StockBadge", () => {
  it("renders Sold out when out of stock", () => {
    render(<StockBadge isOutOfStock={true} stockAvailable={10} />);
    expect(screen.getByText("Sold out")).toBeInTheDocument();
  });

  it("renders low stock warning for 1..5 units", () => {
    render(<StockBadge isOutOfStock={false} stockAvailable={3} />);
    expect(screen.getByText("Only 3 left")).toBeInTheDocument();
  });

  it("renders Sale badge when on sale and stock > 5", () => {
    render(<StockBadge isOutOfStock={false} stockAvailable={20} isOnSale={true} />);
    expect(screen.getByText("Sale")).toBeInTheDocument();
  });

  it("returns null in overlay mode when in stock and not on sale, else In stock", () => {
    const { container } = render(
      <StockBadge isOutOfStock={false} stockAvailable={20} overlay={true} />
    );
    expect(container.firstChild).toBeNull();

    render(<StockBadge isOutOfStock={false} stockAvailable={20} overlay={false} />);
    expect(screen.getByText("In stock")).toBeInTheDocument();
  });
});

describe("state-views", () => {
  it("renders StorefrontError for config error vs runtime error", () => {
    const { rerender } = render(
      <StorefrontError isConfigError={true} message="Missing key" />
    );
    expect(
      screen.getByText("Zoho Commerce Configuration Required")
    ).toBeInTheDocument();
    expect(screen.getByText("Missing key")).toBeInTheDocument();
    expect(screen.getByText(/ZOHO_STORE_DOMAIN/)).toBeInTheDocument();

    rerender(<StorefrontError title="Store Offline" message="Try again" />);
    expect(screen.getByText("Store Offline")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse catalog" })).toHaveAttribute(
      "href",
      "/products"
    );
  });

  it("renders EmptyState with optional action link", () => {
    const { rerender } = render(
      <EmptyState
        title="No matches"
        description="Try another filter"
        actionHref="/collections"
        actionLabel="View collections"
      />
    );
    expect(screen.getByText("No matches")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View collections" })
    ).toHaveAttribute("href", "/collections");

    rerender(<EmptyState title="Nothing here" actionHref="" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders ProductGridSkeleton with requested count", () => {
    const { container } = render(<ProductGridSkeleton count={3} />);
    expect(container.firstChild.children).toHaveLength(3);
  });
});
