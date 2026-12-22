import { describe, expect, it } from "vitest";
import {
  calculateDiscountPercent,
  formatCurrency,
  isCartItemMaxReached,
  parseJsonResponse,
  stripHtml,
} from "@/lib/format";

describe("formatCurrency", () => {
  it("formats INR amounts using en-IN grouping", () => {
    const result = formatCurrency(125000, "INR");
    expect(result).toContain("₹");
    expect(result).toContain("1,25,000");
  });

  it("formats zero and decimal amounts cleanly", () => {
    expect(formatCurrency(0)).toContain("0");
    expect(formatCurrency(1499.5, "INR")).toContain("1,499.5");
  });

  it("accepts numeric strings and negative numbers", () => {
    expect(formatCurrency("499.25", "INR")).toContain("499.25");
    expect(formatCurrency(-250, "INR")).toContain("250");
  });

  it("formats non-INR currencies", () => {
    const usd = formatCurrency(49.99, "USD");
    expect(usd).toMatch(/\$|US\$/);
    expect(usd).toContain("49.99");
  });

  it("returns empty string for non-finite values", () => {
    expect(formatCurrency(NaN)).toBe("");
    expect(formatCurrency(Infinity)).toBe("");
    expect(formatCurrency(-Infinity)).toBe("");
    expect(formatCurrency("not-a-number")).toBe("");
    expect(formatCurrency(undefined)).toBe("");
  });

  it("treats null and empty string as 0 per Number() coercion", () => {
    expect(formatCurrency(null)).toContain("0");
    expect(formatCurrency("")).toContain("0");
  });

  it("falls back to ₹ prefix when Intl rejects an invalid currency code", () => {
    expect(formatCurrency(123.4, "INVALID_CODE")).toBe("₹123.40");
  });
});

describe("stripHtml", () => {
  it("strips HTML tags and decodes common entities", () => {
    const input =
      "<p>Hello&nbsp;<strong>World</strong> &amp; &quot;Friends&quot; &#39;26</p>";
    expect(stripHtml(input)).toBe('Hello World & "Friends" \'26');
  });

  it("collapses multiple whitespace characters and trims", () => {
    expect(stripHtml("  <div> Line 1 </div>\n\t<p>Line   2</p>  ")).toBe(
      "Line 1 Line 2"
    );
  });

  it("handles empty and non-string inputs safely", () => {
    expect(stripHtml("")).toBe("");
    expect(stripHtml(null)).toBe("");
    expect(stripHtml(undefined)).toBe("");
    expect(stripHtml(12345)).toBe("");
  });
});

describe("calculateDiscountPercent", () => {
  it("calculates rounded percentage discount", () => {
    expect(calculateDiscountPercent(750, 1000)).toBe(25);
    expect(calculateDiscountPercent(667, 1000)).toBe(33);
    expect(calculateDiscountPercent("400", "500")).toBe(20);
  });

  it("returns 0 when there is no valid discount", () => {
    expect(calculateDiscountPercent(1000, 1000)).toBe(0);
    expect(calculateDiscountPercent(1200, 1000)).toBe(0);
    expect(calculateDiscountPercent(100, 0)).toBe(0);
    expect(calculateDiscountPercent(100, -50)).toBe(0);
    expect(calculateDiscountPercent(NaN, 1000)).toBe(0);
    expect(calculateDiscountPercent(100, Infinity)).toBe(0);
  });
});

describe("isCartItemMaxReached", () => {
  it("checks stockAvailable and maximumOrderQuantity limits", () => {
    expect(isCartItemMaxReached(null)).toBe(false);
    expect(
      isCartItemMaxReached({ quantity: 2, stockAvailable: 5, maximumOrderQuantity: 10 })
    ).toBe(false);
    expect(
      isCartItemMaxReached({ quantity: 5, stockAvailable: 5, maximumOrderQuantity: 10 })
    ).toBe(true);
    expect(
      isCartItemMaxReached({ quantity: 3, stockAvailable: null, maximumOrderQuantity: 3 })
    ).toBe(true);
  });
});

describe("parseJsonResponse", () => {
  it("parses valid JSON and returns null on empty or non-JSON responses", async () => {
    expect(
      await parseJsonResponse(
        new Response(JSON.stringify({ ok: true }), { status: 200 })
      )
    ).toEqual({ ok: true });
    expect(await parseJsonResponse(new Response(null, { status: 204 }))).toBeNull();
    expect(await parseJsonResponse(new Response("", { status: 200 }))).toBeNull();
    expect(
      await parseJsonResponse(new Response("<html>502 Bad Gateway</html>", { status: 502 }))
    ).toBeNull();
    expect(
      await parseJsonResponse({ json: async () => ({ legacy: 1 }) })
    ).toEqual({ legacy: 1 });
  });
});
