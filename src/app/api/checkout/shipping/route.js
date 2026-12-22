import { handleSessionMutation } from "@/lib/api-response";
import { selectShippingMethod } from "@/lib/zoho/checkout";

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { checkout, sessionUpdates } = await selectShippingMethod(
        session,
        body?.checkoutId,
        body?.shippingChargeId || body?.shippingId
      );
      return {
        payload: { checkout, paymentUrl: checkout?.paymentUrl || null },
        sessionUpdates,
      };
    },
    "Failed to select shipping method."
  );
}
