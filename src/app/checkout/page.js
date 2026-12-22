"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/shared/state-views";
import { useCart } from "@/components/providers/cart-provider";
import { formatCurrency, parseJsonResponse } from "@/lib/format";

function mergePaymentMethods(chk) {
  const base = Array.isArray(chk?.paymentMethods) ? [...chk.paymentMethods] : [];
  if (!chk?.isOfflinePaymentEligible || !Array.isArray(chk?.offlineMethods)) {
    return base;
  }
  const hasOffline = base.some((m) => m.isOffline);
  if (hasOffline) return base;

  for (const om of chk.offlineMethods) {
    base.push({
      name: om.paymentMode || String(om.mode || "cash_on_delivery"),
      label: om.label || "Cash on Delivery",
      description: "",
      isOffline: true,
      mode: om.mode ?? 1001,
      additionalCharges: 0,
      total: om.total ?? null,
      totalFormatted: null,
    });
  }
  return base;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, isLoading: cartLoading, refreshCart } = useCart();

  const [checkout, setCheckout] = React.useState(null);
  const [initializing, setInitializing] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [statusError, setStatusError] = React.useState(null);
  const [selectedPayment, setSelectedPayment] = React.useState("");
  const [couponCode, setCouponCode] = React.useState("");

  const [form, setForm] = React.useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "KA",
    postalCode: "",
    country: "IN",
  });

  const hydrateFromCheckout = React.useCallback((chk) => {
    if (!chk) return;
    setCheckout(chk);

    const shipping = chk.shippingAddress || {};
    const cust = chk.customer || {};
    setForm((prev) => ({
      firstName: shipping.first_name || cust.first_name || prev.firstName,
      lastName: shipping.last_name || cust.last_name || prev.lastName,
      email: cust.email || prev.email,
      phone: shipping.phone || cust.mobile || cust.phone || prev.phone,
      address: shipping.address || prev.address,
      city: shipping.city || prev.city,
      state: shipping.state_code || shipping.state || prev.state,
      postalCode: shipping.zip || prev.postalCode,
      country: shipping.country_code || shipping.country || prev.country || "IN",
    }));

    const methods = mergePaymentMethods(chk);
    if (methods.length > 0) {
      setSelectedPayment((prev) => {
        if (prev && methods.some((m) => m.name === prev)) return prev;
        const firstOnline = methods.find((m) => !m.isOffline);
        return (firstOnline || methods[0]).name;
      });
    }
  }, []);

  const handleCheckoutError = React.useCallback(
    async (data, fallbackMsg) => {
      const code = String(data?.error?.code || "");
      if (code === "253916" || code === "EMPTY_CART") {
        setCheckout(null);
        await refreshCart();
      }
      if (code !== "EMPTY_CART") {
        setStatusError(data?.error?.message || fallbackMsg);
      }
    },
    [refreshCart]
  );

  React.useEffect(() => {
    // Wait until CartProvider finishes initial /api/cart sync so we never race on session cookies.
    if (cartLoading) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/checkout", { cache: "no-store" });
        const data = await parseJsonResponse(res);
        if (cancelled) return;
        if (!res.ok) {
          await handleCheckoutError(
            data,
            `Could not initialize checkout session (HTTP ${res.status}).`
          );
          return;
        }
        if (data?.checkout) {
          hydrateFromCheckout(data.checkout);
        }
      } catch {
        if (!cancelled) {
          setStatusError("Network error while initializing checkout.");
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cartLoading, handleCheckoutError, hydrateFromCheckout]);

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/checkout/address", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutId: checkout?.checkoutId,
          ...form,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        await handleCheckoutError(
          data,
          `Could not save address (HTTP ${res.status}).`
        );
        return;
      }

      let updatedCheckout = data?.checkout;
      // Auto-select the first available shipping option if none is selected yet
      if (
        updatedCheckout?.shippingOptions?.length > 0 &&
        !updatedCheckout.selectedShippingChargeId
      ) {
        const firstShipId = updatedCheckout.shippingOptions[0].shippingChargeId;
        const shipRes = await fetch("/api/checkout/shipping", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutId: updatedCheckout.checkoutId,
            shippingChargeId: firstShipId,
          }),
        });
        const shipData = await parseJsonResponse(shipRes);
        if (!shipRes.ok) {
          hydrateFromCheckout(updatedCheckout);
          await handleCheckoutError(
            shipData,
            `Could not select shipping method (HTTP ${shipRes.status}).`
          );
          return;
        }
        if (shipData?.checkout) {
          updatedCheckout = shipData.checkout;
        }
      }

      hydrateFromCheckout(updatedCheckout);
    } catch {
      setStatusError("Network error while saving your shipping address.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectShipping = async (shippingChargeId) => {
    setSubmitting(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/checkout/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutId: checkout?.checkoutId,
          shippingChargeId,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        await handleCheckoutError(
          data,
          `Could not update shipping method (HTTP ${res.status}).`
        );
        return;
      }
      hydrateFromCheckout(data?.checkout);
    } catch {
      setStatusError("Network error while updating shipping method.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/checkout/coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutId: checkout?.checkoutId,
          couponCode,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        await handleCheckoutError(
          data,
          `Invalid coupon code (HTTP ${res.status}).`
        );
        return;
      }
      hydrateFromCheckout(data?.checkout);
    } catch {
      setStatusError("Network error while applying coupon code.");
    } finally {
      setSubmitting(false);
    }
  };

  const availablePaymentMethods = React.useMemo(
    () => mergePaymentMethods(checkout),
    [checkout]
  );

  const selectedMethodObj = availablePaymentMethods.find(
    (m) => m.name === selectedPayment
  );

  const handleProceedToPayment = async () => {
    if (!checkout?.checkoutId) return;
    if (!checkout.shippingAddressAvailable) {
      setStatusError("Please save your shipping address first.");
      return;
    }
    if (
      (checkout.shippingOptions?.length || 0) > 0 &&
      !checkout.selectedShippingChargeId
    ) {
      setStatusError("Please select a shipping method first.");
      return;
    }

    setSubmitting(true);
    setStatusError(null);
    try {
      if (selectedMethodObj?.isOffline) {
        const res = await fetch("/api/checkout/offline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutId: checkout.checkoutId,
            paymentGateway:
              selectedMethodObj.mode ||
              checkout?.offlineMethods?.[0]?.mode ||
              1001,
          }),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          await handleCheckoutError(
            data,
            `Could not complete order (HTTP ${res.status}).`
          );
          return;
        }
        await refreshCart();
        const orderId = data?.orderId || "";
        router.push(
          orderId
            ? `/checkout/success?orderId=${encodeURIComponent(orderId)}`
            : "/checkout/success"
        );
        return;
      }

      // Direct redirect to Payment Gateway (`zohosecurepay.in`) — bypassing Zoho Commerce storefront page
      const res = await fetch("/api/checkout/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutId: checkout.checkoutId,
          paymentMethod: selectedPayment || "card",
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok || !data?.paymentUrl) {
        await handleCheckoutError(
          data,
          `Unable to launch payment gateway (HTTP ${res.status}).`
        );
        return;
      }

      window.location.href = data.paymentUrl;
    } catch {
      setStatusError("Network error while connecting to payment gateway.");
    } finally {
      setSubmitting(false);
    }
  };

  if (initializing || cartLoading) {
    return (
      <div className="storefront-container storefront-section space-y-6">
        <Skeleton className="h-10 w-52" />
        <div className="grid gap-8 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-3xl lg:col-span-7" />
          <Skeleton className="h-72 rounded-3xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  const items = checkout?.lineItems?.length ? checkout.lineItems : cart.items;
  if (!checkout && items.length === 0) {
    return (
      <div className="storefront-container storefront-section max-w-4xl">
        <EmptyState
          title="No items in bag to check out"
          description="Add products to your bag before proceeding to payment."
          actionHref="/products"
          actionLabel="Browse Products"
        />
      </div>
    );
  }

  const countries = checkout?.supportedCountries || [];
  const selectedCountryObj = countries.find((c) => c.code === form.country);
  const states = selectedCountryObj?.states || [];
  const currency = checkout?.currencyCode || cart.currency || "INR";
  const displayTotal = checkout?.total ?? cart.totalPrice ?? cart.subTotal;

  const isReadyForGateway =
    Boolean(checkout?.shippingAddressAvailable) &&
    ((checkout?.shippingOptions?.length || 0) === 0 ||
      Boolean(checkout?.selectedShippingChargeId));

  return (
    <div className="storefront-container storefront-section">
      <Breadcrumb className="mb-6">
        <BreadcrumbList className="text-xs sm:text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/cart" />}>
              Shopping Bag
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="font-medium">Checkout</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="mb-8 space-y-2 border-b border-border pb-8">
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Checkout
        </h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Enter your delivery details, select shipping, and proceed directly to
          the secure payment gateway.
        </p>
      </div>

      {statusError && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle />
          <AlertTitle>Checkout Notice</AlertTitle>
          <AlertDescription>{statusError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-6 lg:col-span-7">
          {/* Step 1: Contact & Shipping Address */}
          <Card className="shadow-(--storefront-shadow-card)">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-lg">
                <span>1. Contact &amp; Shipping Address</span>
                {checkout?.shippingAddressAvailable && (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSaveAddress}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    required
                    value={form.firstName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, firstName: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    required
                    value={form.lastName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, lastName: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, email: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Mobile Number</Label>
                  <Input
                    id="phone"
                    required
                    value={form.phone}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, phone: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="address">Street Address</Label>
                  <Input
                    id="address"
                    required
                    value={form.address}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, address: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    required
                    value={form.city}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, city: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="postalCode">PIN / Postal Code</Label>
                  <Input
                    id="postalCode"
                    required
                    value={form.postalCode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, postalCode: e.target.value }))
                    }
                  />
                </div>

                {countries.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label>Country</Label>
                    <Select
                      value={form.country}
                      onValueChange={(val) =>
                        setForm((p) => ({ ...p, country: val, state: "" }))
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {(value) =>
                            countries.find((c) => c.code === value)?.name ??
                            "Select country"
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {countries.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="country">Country Code</Label>
                    <Input
                      id="country"
                      required
                      value={form.country}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, country: e.target.value }))
                      }
                    />
                  </div>
                )}

                {states.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label>State</Label>
                    <Select
                      value={form.state}
                      onValueChange={(val) =>
                        setForm((p) => ({ ...p, state: val }))
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {(value) =>
                            states.find((st) => st.code === value)?.name ??
                            "Select state"
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {states.map((st) => (
                          <SelectItem key={st.code} value={st.code}>
                            {st.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="state">State Code</Label>
                    <Input
                      id="state"
                      required
                      placeholder="e.g. KA, MH, DL"
                      value={form.state}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, state: e.target.value }))
                      }
                    />
                  </div>
                )}

                <div className="pt-2 sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto"
                  >
                    {submitting
                      ? "Saving Address..."
                      : checkout?.shippingAddressAvailable
                      ? "Update Address & Refresh Shipping"
                      : "Save Address & Continue"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Step 2: Shipping Method */}
          {(checkout?.shippingOptions?.length || 0) > 0 && (
            <Card className="shadow-(--storefront-shadow-card)">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Truck className="size-4" />
                  <span>2. Delivery Method</span>
                  {checkout.selectedShippingChargeId && (
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {checkout.shippingOptions.map((option) => {
                  const active =
                    checkout.selectedShippingChargeId ===
                    option.shippingChargeId;
                  return (
                    <Button
                      key={option.shippingChargeId}
                      type="button"
                      variant={active ? "default" : "outline"}
                      disabled={submitting}
                      onClick={() =>
                        handleSelectShipping(option.shippingChargeId)
                      }
                      className="h-auto w-full justify-between rounded-2xl px-4 py-3 text-left"
                    >
                      <div>
                        <p className="font-medium">{option.name}</p>
                        {option.deliveryTitle && (
                          <p
                            className={`text-xs ${
                              active
                                ? "text-primary-foreground/80"
                                : "text-muted-foreground"
                            }`}
                          >
                            {option.deliveryTitle}
                          </p>
                        )}
                      </div>
                      <span className="font-semibold tabular-nums">
                        {option.shippingChargeFormatted ||
                          formatCurrency(option.shippingCharge, currency)}
                      </span>
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Step 3: Coupon & Direct Payment Gateway */}
          <Card className="shadow-(--storefront-shadow-card)">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CreditCard className="size-4" />
                <span>3. Payment</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={handleApplyCoupon} className="space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="Discount coupon code (optional)"
                      className="pl-9"
                    />
                  </div>
                  <Button type="submit" variant="secondary" disabled={submitting}>
                    Apply
                  </Button>
                </div>
                {checkout?.couponError && (
                  <p role="status" className="text-xs text-destructive">
                    {checkout.couponError}
                  </p>
                )}
              </form>

              {availablePaymentMethods.length > 0 && (
                <div className="space-y-2.5">
                  <Label>Select Payment Method</Label>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {availablePaymentMethods.map((method) => {
                      const active = selectedPayment === method.name;
                      return (
                        <Button
                          key={method.name}
                          type="button"
                          variant={active ? "default" : "outline"}
                          onClick={() => setSelectedPayment(method.name)}
                          className="h-auto justify-start rounded-2xl px-4 py-3 text-left"
                        >
                          <div>
                            <p className="font-medium">{method.label}</p>
                            <p
                              className={`text-xs ${
                                active
                                  ? "text-primary-foreground/80"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {method.isOffline
                                ? "Pay upon delivery"
                                : "Direct secure payment gateway"}
                            </p>
                          </div>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              <Button
                type="button"
                size="lg"
                disabled={submitting || !isReadyForGateway}
                onClick={handleProceedToPayment}
                className="h-11 w-full gap-2"
              >
                <Lock className="size-4" />
                {submitting
                  ? "Connecting to Payment Gateway..."
                  : selectedMethodObj?.isOffline
                  ? `Place Order (${formatCurrency(displayTotal, currency)})`
                  : `Pay ${formatCurrency(displayTotal, currency)} via Payment Gateway`}
              </Button>

              {!isReadyForGateway && (
                <p className="text-xs text-muted-foreground">
                  Save your shipping address and select a delivery method above
                  to unlock payment.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-5">
          <Card className="storefront-surface-subtle sticky top-24 shadow-(--storefront-shadow-card)">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y divide-border">
                {items.map((item) => {
                  const key = item.lineItemId || item.variantId || item.itemId;
                  const price = item.itemTotal ?? item.totalPrice ?? 0;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative size-12 shrink-0 overflow-hidden rounded-(--storefront-radius-control) border border-border bg-(--storefront-surface-media)">
                          {item.imageUrl ? (
                            <Image
                              src={item.imageUrl}
                              alt={item.name}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-muted-foreground">
                              <ShoppingBag className="size-4 opacity-40" />
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="font-medium">{item.name}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            Qty: {item.quantity}
                          </p>
                        </div>
                      </div>
                      <span className="font-medium tabular-nums">
                        {formatCurrency(price, currency)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <Separator />

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      checkout?.subTotal ?? cart.subTotal,
                      currency
                    )}
                  </span>
                </div>
                {checkout?.shippingCharge > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Shipping</span>
                    <span className="tabular-nums">
                      {formatCurrency(checkout.shippingCharge, currency)}
                    </span>
                  </div>
                )}
                {checkout?.discountTotal > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="tabular-nums">
                      -{formatCurrency(checkout.discountTotal, currency)}
                    </span>
                  </div>
                )}
                {checkout?.taxTotal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax</span>
                    <span className="tabular-nums">
                      {formatCurrency(checkout.taxTotal, currency)}
                    </span>
                  </div>
                )}
              </div>

              <Separator />

              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">
                  {formatCurrency(displayTotal, currency)}
                </span>
              </div>

              <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-background/70 p-3 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 shrink-0 text-foreground" />
                <span>
                  Online payments route directly to Zoho SecurePay without
                  leaving your custom checkout flow until payment entry.
                </span>
              </div>

              <Link
                href="/cart"
                className={buttonVariants({
                  variant: "outline",
                  className: "w-full",
                })}
              >
                Edit Bag
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
