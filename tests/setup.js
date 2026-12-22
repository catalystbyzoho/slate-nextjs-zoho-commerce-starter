import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Mock next/image as a plain <img> element for jsdom component tests
vi.mock("next/image", () => ({
  default: function MockImage({
    src,
    alt,
    fill: _fill,
    unoptimized: _unoptimized,
    priority: _priority,
    ...rest
  }) {
    return React.createElement("img", {
      src: typeof src === "string" ? src : "",
      alt: alt || "",
      ...rest,
    });
  },
}));

// Mock next/link as a plain <a> element for jsdom component tests
vi.mock("next/link", () => ({
  default: function MockLink({ href, children, ...rest }) {
    return React.createElement(
      "a",
      {
        href: typeof href === "string" ? href : String(href?.pathname || ""),
        ...rest,
      },
      children
    );
  },
}));

// jsdom doesn't implement matchMedia or ResizeObserver cleanly for Base UI / shadcn
if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  if (typeof Element !== "undefined" && !Element.prototype.getAnimations) {
    Element.prototype.getAnimations = () => [];
  }
}

afterEach(() => {
  cleanup();
});
