import { handleSessionMutation } from "@/lib/api-response";
import { processOfflinePayment } from "@/lib/zoho/checkout";

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { orderId, sessionUpdates } = await processOfflinePayment(
        session,
        body?.checkoutId,
        body?.paymentGateway || 1001
      );
      return { payload: { orderId }, sessionUpdates };
    },
    "Failed to process offline order."
  );
}
