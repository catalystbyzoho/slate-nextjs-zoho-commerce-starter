/**
 * Currency, text, and image formatting utilities shared across server and client.
 */

export function formatCurrency(amount, currency = "INR") {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return "";
  }
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2,
    }).format(numeric);
  } catch {
    return `₹${numeric.toFixed(2)}`;
  }
}

export function stripHtml(html) {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function calculateDiscountPercent(sellingPrice, labelPrice) {
  const sell = Number(sellingPrice);
  const label = Number(labelPrice);
  if (!Number.isFinite(sell) || !Number.isFinite(label) || label <= sell || label <= 0) {
    return 0;
  }
  return Math.round(((label - sell) / label) * 100);
}

export function isCartItemMaxReached(item) {
  if (!item) return false;
  return (
    (item.stockAvailable !== null && item.quantity >= item.stockAvailable) ||
    (item.maximumOrderQuantity !== null &&
      item.maximumOrderQuantity !== undefined &&
      item.quantity >= item.maximumOrderQuantity)
  );
}

export async function parseJsonResponse(response) {
  if (typeof response?.text !== "function") {
    return typeof response?.json === "function"
      ? response.json().catch(() => null)
      : null;
  }
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
