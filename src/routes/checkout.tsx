import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { cleanVariantLabel } from "@/lib/product-options";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, CreditCard, Loader2, Smartphone, Truck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { BackToShopLink } from "@/components/storefront/back-to-shop";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCart } from "@/lib/cart";
import { checkoutAttemptKey, clearCheckoutAttemptKey } from "@/lib/checkout-key";
import { createOrder, startCardPayment, startMpesaPayment } from "@/lib/checkout.functions";
import { money } from "@/lib/storefront";
import { getDeliveryZones } from "@/lib/storefront.functions";

const zonesQuery = queryOptions({
  queryKey: ["delivery-zones"],
  queryFn: () => getDeliveryZones(),
  staleTime: 60_000,
});

export const Route = createFileRoute("/checkout")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(zonesQuery);
  },
  head: () => ({
    meta: [
      { title: "Checkout — Scentlyn" },
      {
        name: "description",
        content: "Choose delivery and secure payment for your Scentlyn order.",
      },
      { property: "og:title", content: "Checkout — Scentlyn" },
      { property: "og:description", content: "Complete your Scentlyn order securely." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutPage,
  errorComponent: () => <CheckoutError />,
  notFoundComponent: () => <CheckoutError />,
});

function CheckoutPage() {
  const cart = useCart();
  const { data: zones } = useSuspenseQuery(zonesQuery);
  const navigate = useNavigate();
  const createOrderFn = useServerFn(createOrder);
  const startMpesaFn = useServerFn(startMpesaPayment);
  const startCardFn = useServerFn(startCardPayment);
  const [zoneId, setZoneId] = useState("");
  const [zoneError, setZoneError] = useState("");
  const [method, setMethod] = useState<"mpesa" | "card" | "cod">("mpesa");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const zone = zones.find((item) => item.id === zoneId);
  const fee = Number(zone?.delivery_fee ?? 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cart.items.length || submitting) return;
    if (!zoneId) {
      setZoneError("Choose your delivery area before placing your order.");
      return;
    }
    setSubmitting(true);
    setError("");
    setZoneError("");
    const form = new FormData(event.currentTarget);
    let orderId: string | null = null;
    try {
      const identity = JSON.stringify({
        fullName: String(form.get("fullName") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim(),
        email: String(form.get("email") ?? "").trim(),
        deliveryZoneId: zoneId,
        address: String(form.get("address") ?? "").trim(),
        method,
        items: cart.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
      });
      const key = checkoutAttemptKey(window.sessionStorage, identity, () => crypto.randomUUID());
      const result = await createOrderFn({
        data: {
          customer: {
            fullName: String(form.get("fullName") ?? ""),
            phone: String(form.get("phone") ?? ""),
            email: String(form.get("email") ?? "") || null,
          },
          deliveryZoneId: zoneId,
          deliveryAddressNote: String(form.get("address") ?? "") || null,
          paymentMethod: method,
          checkoutKey: key,
          items: cart.items.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
          })),
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      orderId = result.orderId;
      cart.clear();
      clearCheckoutAttemptKey(window.sessionStorage);
      sessionStorage.setItem(
        `scentlyn-order-${result.orderId}`,
        JSON.stringify({ orderNumber: result.orderNumber, method, phone: result.phone }),
      );
      if (method === "cod") {
        await navigate({
          to: "/order/$orderId",
          params: { orderId: result.orderId },
          search: { waiting: false },
        });
        return;
      }
      try {
        if (method === "mpesa") {
          const payment = await startMpesaFn({ data: { orderId: result.orderId } });
          if (payment.ok && payment.checkoutUrl) {
            window.location.assign(payment.checkoutUrl);
            return;
          }
        } else {
          const payment = await startCardFn({ data: { orderId: result.orderId } });
          if (payment.ok && payment.checkoutUrl) {
            window.location.assign(payment.checkoutUrl);
            return;
          }
        }
      } catch {
        // The saved order remains available with a retry action on its order page.
      }
      await navigate({
        to: "/order/$orderId",
        params: { orderId: result.orderId },
        search: { waiting: true },
      });
    } catch {
      setError(
        orderId
          ? "Your order is saved. Open its order page to retry payment."
          : "We couldn't save your order. Your cart is still here—please try again.",
      );
      if (orderId)
        await navigate({ to: "/order/$orderId", params: { orderId }, search: { waiting: true } });
    } finally {
      setSubmitting(false);
    }
  }

  if (!cart.ready) return <div className="mx-auto h-96 max-w-6xl animate-pulse bg-muted" />;
  if (!cart.items.length)
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="font-display text-5xl">Your cart is empty</h1>
        <BackToShopLink className={`${buttonVariants()} mt-6`}>Start shopping</BackToShopLink>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mx-auto mb-10 flex max-w-lg items-center justify-between text-xs font-bold uppercase">
        <span className="text-muted-foreground">Cart</span>
        <span className="mx-3 h-px flex-1 bg-border" />
        <span>Delivery</span>
        <span className="mx-3 h-px flex-1 bg-border" />
        <span className="text-muted-foreground">Payment</span>
      </div>
      <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="bg-card p-5 sm:p-8">
          <h1 className="font-display text-5xl font-semibold">Delivery details</h1>
          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            <Field label="Full name" name="fullName" autoComplete="name" required />
            <Field
              label="Phone number"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="07XX XXX XXX"
              required
            />
            <Field label="Email (optional)" name="email" type="email" autoComplete="email" />
            <div>
              <Label htmlFor="zone">Delivery area</Label>
              {zones.length ? (
                <>
                  <Select
                    name="deliveryZoneId"
                    value={zoneId}
                    onValueChange={(value) => {
                      setZoneId(value);
                      setZoneError("");
                    }}
                  >
                    <SelectTrigger
                      id="zone"
                      aria-required="true"
                      aria-invalid={Boolean(zoneError)}
                      aria-describedby={zoneError ? "zone-error" : undefined}
                      className="mt-2 h-11 bg-card text-sm data-[state=open]:border-accent"
                    >
                      <SelectValue placeholder="Choose your area">
                        {zone ? (
                          <span className="flex w-full min-w-0 items-center justify-between gap-3">
                            <span className="truncate">{zone.zone_name}</span>
                            <span className="shrink-0 font-bold">
                              {money(Number(zone.delivery_fee))}
                            </span>
                          </span>
                        ) : null}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      sideOffset={4}
                      className="max-h-72 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] border-border bg-card text-card-foreground shadow-lg"
                    >
                      {zones.map((item) => (
                        <SelectItem
                          key={item.id}
                          value={item.id}
                          textValue={item.zone_name}
                          className="min-h-12 cursor-pointer border-l-2 border-transparent py-2.5 pl-3 pr-9 focus:bg-background focus:text-foreground data-[state=checked]:border-accent data-[state=checked]:bg-secondary [&_svg]:text-accent"
                        >
                          <span className="flex w-full min-w-0 items-center justify-between gap-4 whitespace-nowrap">
                            <span>{item.zone_name}</span>
                            <strong className="shrink-0">{money(Number(item.delivery_fee))}</strong>
                          </span>
                          {item.note ? (
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {item.note}
                            </span>
                          ) : null}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {zoneError ? (
                    <p id="zone-error" role="alert" className="mt-2 text-sm text-destructive">
                      {zoneError}
                    </p>
                  ) : null}
                </>
              ) : (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  Delivery areas are temporarily unavailable. Please contact us before placing your
                  order.
                </p>
              )}
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="address">Estate, building and landmark</Label>
              <Textarea
                id="address"
                name="address"
                autoComplete="street-address"
                className="mt-2"
                rows={3}
                required
              />
            </div>
          </div>

          <h2 className="mt-10 font-display text-3xl font-semibold">Payment</h2>
          <fieldset className="mt-4 grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">Payment method</legend>
            {[
              { id: "mpesa", label: "M-Pesa", icon: Smartphone },
              { id: "card", label: "Card", icon: CreditCard },
              { id: "cod", label: "Cash on delivery", icon: Truck },
            ].map(({ id, label, icon: Icon }) => (
              <Label
                key={id}
                htmlFor={`payment-${id}`}
                className={`flex cursor-pointer items-center gap-3 border p-4 ${method === id ? "border-accent bg-secondary" : "border-border"}`}
              >
                <input
                  type="radio"
                  id={`payment-${id}`}
                  name="paymentMethod"
                  value={id}
                  checked={method === id}
                  onChange={() => setMethod(id as typeof method)}
                  className="size-4 accent-primary"
                />
                <Icon className="size-5 text-accent" />
                <span className="text-sm font-bold">{label}</span>
              </Label>
            ))}
          </fieldset>
          {method === "card" ? (
            <div className="mt-4 border-l-2 border-accent bg-secondary p-4 text-sm">
              You’ll enter your card details securely on Pesapal after placing the order.
            </div>
          ) : null}
          {method === "mpesa" ? (
            <div className="mt-4 border-l-2 border-accent bg-secondary p-4 text-sm">
              Pay with M-Pesa securely on Pesapal.
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="mt-5 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <aside className="h-fit bg-secondary p-6">
          <h2 className="font-display text-3xl font-semibold">Your order</h2>
          <div className="mt-5 space-y-3">
            {cart.items.map((item) => (
              <div key={item.key} className="flex justify-between gap-3 text-sm">
                <span>
                  {item.quantity} × {item.name}
                  {item.variantLabel ? <span className="block text-xs text-muted-foreground">{cleanVariantLabel(item.variantLabel)}</span> : null}
                </span>
                <strong className="shrink-0">{money(item.price * item.quantity)}</strong>
              </div>
            ))}
          </div>
          <div className="mt-5 space-y-3 border-t border-border pt-5 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{money(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery</span>
              <span>{zone ? money(fee) : "—"}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-4 text-lg font-extrabold">
              <span>Total</span>
              <span>{money(cart.subtotal + fee)}</span>
            </div>
          </div>
          <Button
            type="submit"
            size="lg"
            className="mt-6 w-full"
            disabled={submitting || !zones.length}
          >
            {submitting ? (
              <>
                <Loader2 className="animate-spin" />
                Placing order…
              </>
            ) : method === "mpesa" ? (
              "Pay with M-Pesa"
            ) : method === "card" ? (
              "Continue to Pesapal"
            ) : (
              "Place order"
            )}
          </Button>
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <Check className="mt-0.5 size-4 shrink-0 text-accent" />
            Prices and stock are checked securely before your order is saved.
          </p>
        </aside>
      </form>
    </div>
  );
}

function Field({
  label,
  name,
  ...props
}: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} className="mt-2 h-11" {...props} />
    </div>
  );
}

function CheckoutError() {
  return (
    <div className="mx-auto max-w-xl px-5 py-24 text-center">
      <h1 className="font-display text-5xl">Checkout is unavailable</h1>
      <p className="mt-3 text-muted-foreground">Please try again shortly.</p>
      <Button className="mt-6" asChild>
        <Link to="/cart">Return to cart</Link>
      </Button>
    </div>
  );
}
