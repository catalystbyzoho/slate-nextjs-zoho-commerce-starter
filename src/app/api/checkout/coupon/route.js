import { handleSessionMutation } from "@/lib/api-response";
import { applyCheckoutCoupon } from "@/lib/zoho/checkout";

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { checkout, sessionUpdates } = await applyCheckoutCoupon(
        session,
        body?.checkoutId,
        body?.couponCode || ""
      );
      return {
        payload: { checkout, paymentUrl: checkout?.paymentUrl || null },
        sessionUpdates,
      };
    },
    "Failed to apply coupon."
  );
}
