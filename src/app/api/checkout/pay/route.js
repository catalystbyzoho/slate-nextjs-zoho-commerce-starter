import { handleSessionMutation } from "@/lib/api-response";
import { startDirectPaymentGateway } from "@/lib/zoho/checkout";

export function POST(request) {
  return handleSessionMutation(
    request,
    async (body, session) => {
      const { checkout, paymentUrl, sessionUpdates } =
        await startDirectPaymentGateway(
          session,
          body?.checkoutId,
          body?.paymentMethod || "card"
        );
      return { payload: { checkout, paymentUrl }, sessionUpdates };
    },
    "Failed to initiate payment gateway."
  );
}
