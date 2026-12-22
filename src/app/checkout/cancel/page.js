import Link from "next/link";
import { XCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function CheckoutCancelPage() {
  return (
    <div className="storefront-container storefront-section max-w-xl">
      <Card className="shadow-(--storefront-shadow-card)">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <XCircle className="size-6" />
          </div>
          <p className="storefront-kicker">Payment Incomplete</p>
          <CardTitle className="storefront-heading text-2xl font-semibold">
            Checkout Cancelled
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 text-center">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your payment was not completed and no order was finalized. Your bag
            items remain saved so you can resume anytime.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/cart" className={buttonVariants()}>
              Return to Bag
            </Link>
            <Link
              href="/products"
              className={buttonVariants({ variant: "outline" })}
            >
              Browse Products
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
