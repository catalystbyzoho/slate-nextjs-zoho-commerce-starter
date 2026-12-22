import { NextResponse } from "next/server";
import { applyStoreSessionCookie, getStoreSession } from "@/lib/session";
import { isInvalidCartError, ZohoApiError } from "@/lib/zoho/client";

const publicMessages = new Map([
  ["ZOHO_CONFIG_MISSING", "Configure the Zoho Commerce OAuth settings on the server."],
  ["ZOHO_DOMAIN_MISSING", "Configure the published Zoho Commerce store domain on the server."],
  ["ZOHO_TIMEOUT", "Zoho Commerce took too long to respond. Please try again."],
  ["253916", "Your cart has expired. Add items to your cart again."],
  ["EMPTY_CART", "Your cart is empty. Add items before starting checkout."],
  ["INVALID_JSON", "Invalid JSON request body."],
  ["INVALID_INPUT", "A required value is missing or invalid."],
  ["INVALID_QUANTITY", "Enter a valid quantity."],
  ["INVALID_ADDRESS", "Complete the required address fields."],
  ["OUT_OF_STOCK", "This item is currently out of stock."],
  ["INSUFFICIENT_STOCK", "The requested quantity is not available."],
  ["PAYMENT_URL_MISSING", "The payment page is unavailable. Check your address and shipping method."],
  ["NOT_FOUND", "The requested item was not found."],
]);

export function apiErrorResponse(error, fallbackMessage = "An unexpected error occurred.") {
  const isZohoError = error instanceof ZohoApiError;
  const code = isZohoError
    ? isInvalidCartError(error) ? "253916" : error.code
    : null;
  const publicMessage = publicMessages.get(code);
  const publicCode = publicMessage
    ? code
    : isZohoError ? "ZOHO_API_ERROR" : "INTERNAL_ERROR";
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;

  if (!publicMessage || status >= 500) {
    console.error("[Zoho Commerce API]", { code: publicCode, status });
  }

  const response = NextResponse.json({
    error: {
      message: publicMessage || fallbackMessage,
      code: publicCode,
      isConfigError: publicCode === "ZOHO_CONFIG_MISSING" || publicCode === "ZOHO_DOMAIN_MISSING",
    },
  }, { status });

  if (isZohoError && error.clearedSession) {
    applyStoreSessionCookie(response, error.clearedSession);
  }

  return response;
}

/**
 * Shared wrapper for POST/PUT/DELETE route handlers that parse a JSON body,
 * read the encrypted store session, run a mutation, and persist updated session cookies.
 */
export async function handleSessionMutation(request, handler, fallbackMessage) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      throw new ZohoApiError("Invalid JSON request body.", {
        status: 400,
        code: "INVALID_JSON",
      });
    }
    const session = await getStoreSession();
    const { payload, sessionUpdates } = await handler(body, session);

    const response = NextResponse.json(payload);
    if (sessionUpdates) {
      applyStoreSessionCookie(response, sessionUpdates);
    }
    return response;
  } catch (error) {
    return apiErrorResponse(error, fallbackMessage);
  }
}
