import { handleSessionMutation } from "@/lib/api-response";
import { saveCheckoutAddress } from "@/lib/zoho/checkout";

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { checkout, sessionUpdates } = await saveCheckoutAddress(
        session,
        body?.checkoutId,
        body
      );
      return {
        payload: { checkout, paymentUrl: checkout?.paymentUrl || null },
        sessionUpdates,
      };
    },
    "Failed to save shipping address."
  );
}
