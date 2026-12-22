import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getStoreSession } from "@/lib/session";
import { verifyOrderById } from "@/lib/zoho/checkout";
import { formatCurrency } from "@/lib/format";
import { ClearCartOnSuccess } from "@/components/checkout/clear-cart-on-success";

export const dynamic = "force-dynamic";

export default async function CheckoutSuccessPage({ searchParams }) {
  const params = await searchParams;
  const orderId = params?.orderId || params?.salesorder_id || "";
  const session = await getStoreSession();

  const verification = orderId
    ? await verifyOrderById(orderId, session)
    : { verified: false, order: null };

  const order = verification.order;

  return (
    <div className="storefront-container storefront-section max-w-2xl">
      <ClearCartOnSuccess orderId={orderId} verified={verification.verified} />
      <Card className="shadow-(--storefront-shadow-card)">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            {verification.verified ? (
              <CheckCircle2 className="size-6" />
            ) : (
              <Clock className="size-6" />
            )}
          </div>
          <p className="storefront-kicker">Order Confirmation</p>
          <CardTitle className="storefront-heading text-2xl font-semibold">
            {verification.verified
              ? "Order Verified with Zoho Commerce"
              : "Checkout Return Received"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {verification.verified && order ? (
            <div className="storefront-surface-subtle space-y-4 rounded-2xl border border-border p-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Order Number</span>
                <span className="font-semibold tabular-nums">
                  {order.salesorderNumber || order.salesorderId}
                </span>
              </div>
              {order.status && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Order Status</span>
                  <Badge variant="outline">{order.status}</Badge>
                </div>
              )}
              {order.paymentStatus && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Payment Status</span>
                  <Badge variant="secondary">{order.paymentStatus}</Badge>
                </div>
              )}
              {typeof order.total === "number" && (
                <div className="flex items-center justify-between border-t border-border pt-3 font-semibold">
                  <span>Order Total</span>
                  <span className="tabular-nums">
                    {formatCurrency(order.total, order.currencyCode || "INR")}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-center text-sm leading-relaxed text-muted-foreground">
              Your checkout returned to the storefront, but we could not
              verify the order for this session. Check your order confirmation
              from Zoho Commerce for the latest status.
            </p>
          )}

          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href="/products"
              className={buttonVariants({ className: "gap-2" })}
            >
              Continue Shopping
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/"
              className={buttonVariants({ variant: "outline" })}
            >
              Return Home
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
