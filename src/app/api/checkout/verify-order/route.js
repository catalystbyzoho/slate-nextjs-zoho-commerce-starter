import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { applyStoreSessionCookie, getStoreSession } from "@/lib/session";
import { verifyOrderById } from "@/lib/zoho/checkout";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get("orderId") || searchParams.get("salesorder_id") || "";
    const session = await getStoreSession();
    const verification = await verifyOrderById(orderId, session);
    const response = NextResponse.json(verification, {
      headers: { "Cache-Control": "private, no-store" },
    });

    if (verification.verified && session.checkoutOrderId !== verification.order.salesorderId) {
      const completedCheckout = session.checkoutId === session.paymentCheckoutId;
      applyStoreSessionCookie(response, {
        ...session,
        ...(completedCheckout ? { cartId: null, checkoutId: null } : {}),
        paymentCheckoutId: null,
        checkoutOrderId: verification.order.salesorderId,
      });
    }

    return response;
  } catch (error) {
    return apiErrorResponse(error, "Failed to verify order.");
  }
}
