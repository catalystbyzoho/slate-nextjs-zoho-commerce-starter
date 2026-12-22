import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { applyStoreSessionCookie, getStoreSession } from "@/lib/session";
import { getCheckout } from "@/lib/zoho/checkout";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const session = await getStoreSession();
    const explicitId = searchParams.get("checkoutId") || "";

    const { checkout, sessionUpdates } = await getCheckout(session, explicitId);

    const response = NextResponse.json({
      checkout,
      paymentUrl: checkout?.paymentUrl || null,
    });
    if (sessionUpdates) {
      applyStoreSessionCookie(response, sessionUpdates);
    }
    return response;
  } catch (error) {
    return apiErrorResponse(error, "Failed to load checkout details.");
  }
}
