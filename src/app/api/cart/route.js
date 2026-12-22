import { NextResponse } from "next/server";
import { apiErrorResponse, handleSessionMutation } from "@/lib/api-response";
import { applyStoreSessionCookie, getStoreSession } from "@/lib/session";
import {
  addToCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from "@/lib/zoho/cart";

export async function GET() {
  try {
    const session = await getStoreSession();
    const { cart, sessionUpdates } = await getCart(session);

    const response = NextResponse.json({ cart });
    if (sessionUpdates) {
      applyStoreSessionCookie(response, sessionUpdates);
    }
    return response;
  } catch (error) {
    return apiErrorResponse(error, "Failed to load shopping cart.");
  }
}

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { cart, message, sessionUpdates } = await addToCart(session, {
        productVariantId: body?.productVariantId,
        quantity: body?.quantity ?? 1,
        customFields: body?.customFields,
      });
      return { payload: { cart, message }, sessionUpdates };
    },
    "Failed to add item to cart."
  );
}

export function PUT(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { cart, message, sessionUpdates } = await updateCartItem(session, {
        productVariantId: body?.productVariantId,
        quantity: body?.quantity,
      });
      return { payload: { cart, message }, sessionUpdates };
    },
    "Failed to update cart item."
  );
}

export function DELETE(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { cart, message, sessionUpdates } = await removeCartItem(session, {
        productVariantId: body?.productVariantId,
      });
      return { payload: { cart, message }, sessionUpdates };
    },
    "Failed to remove item from cart."
  );
}
