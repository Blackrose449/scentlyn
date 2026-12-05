import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shellQuery } from "@/lib/storefront-queries";
import { settingText } from "@/lib/storefront";
import { openWhatsApp, whatsappLink } from "@/lib/whatsapp";

const title = "Help — FAQs, Shipping & Returns — Scentlyn";
const description = "Answers to common questions, delivery information, returns and how to track your Scentlyn order.";

export const TRACK_ORDER_MESSAGE = "Hello Scentlyn, I'd like to track my order. My order number is: ";

export const Route = createFileRoute("/help")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }], links: [{ rel: "canonical", href: "/help" }] }),
  component: HelpPage,
});

// NOTE: edit the wording below so it matches Scentlyn's real policies (delivery fees/times, return window).
const FAQS: { q: string; a: string }[] = [
  { q: "How do I place an order?", a: "Browse the shop, choose your size or option, add it to your cart and go to checkout. You'll receive an order number starting with SCN- once your order is placed." },
  { q: "Which payment methods do you accept?", a: "You can pay with M-Pesa, by card (Visa or Mastercard), or choose cash on delivery at checkout." },
  { q: "I can't add a product to my cart. Why?", a: "Products that are out of stock can't be added to the cart. Message us on WhatsApp and we'll let you know when it's back." },
  { q: "Can I change or cancel my order?", a: "Message us on WhatsApp as soon as possible with your order number and we'll do our best to help before it is dispatched." },
  { q: "Are your products genuine?", a: "Yes. We stock 100% genuine products." },
];

function HelpPage() {
  const client = useQueryClient();
  const { data } = useQuery(shellQuery(client));
  const whatsapp = settingText(data?.settings ?? {}, "store_whatsapp");
  const chat = (message?: string) => whatsapp ? <a href={whatsappLink(whatsapp, message)} onClick={(event) => { event.preventDefault(); openWhatsApp(whatsapp, message); }} className="font-bold text-accent underline underline-offset-4">WhatsApp</a> : <span>WhatsApp</span>;
  return <div className="bg-card">
    <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-accent">Help</p>
      <h1 className="mt-4 font-display text-4xl font-semibold leading-tight sm:text-5xl">How can we help?</h1>
      <nav aria-label="Help topics" className="mt-8 flex flex-wrap gap-3 text-sm font-bold">
        <Link to="/help" hash="track" className="rounded-full border border-border px-4 py-2 hover:border-accent hover:text-accent">Track order</Link>
        <Link to="/help" hash="faqs" className="rounded-full border border-border px-4 py-2 hover:border-accent hover:text-accent">FAQs</Link>
        <Link to="/help" hash="shipping" className="rounded-full border border-border px-4 py-2 hover:border-accent hover:text-accent">Shipping & delivery</Link>
        <Link to="/help" hash="returns" className="rounded-full border border-border px-4 py-2 hover:border-accent hover:text-accent">Returns</Link>
      </nav>

      <section id="track" className="scroll-mt-24 pt-14">
        <h2 className="font-display text-3xl font-semibold">Track your order</h2>
        <p className="mt-4 leading-8 text-foreground/85">Have your order number ready (it looks like SCN-XXXXXXXX) and send it to us on {chat(TRACK_ORDER_MESSAGE)}. We'll tell you where your order is.</p>
        {whatsapp && <button type="button" onClick={() => openWhatsApp(whatsapp, TRACK_ORDER_MESSAGE)} className="mt-5 inline-flex h-11 items-center rounded-full bg-whatsapp px-6 text-sm font-bold text-whatsapp-foreground hover:opacity-90">Track my order on WhatsApp</button>}
      </section>

      <section id="faqs" className="scroll-mt-24 pt-14">
        <h2 className="font-display text-3xl font-semibold">Frequently asked questions</h2>
        <div className="mt-5 divide-y divide-border border-y border-border">
          {FAQS.map((item) => <details key={item.q} className="group py-4">
            <summary className="cursor-pointer list-none font-bold marker:hidden [&::-webkit-details-marker]:hidden"><span className="flex items-center justify-between gap-4">{item.q}<span aria-hidden="true" className="text-accent transition-transform group-open:rotate-45">+</span></span></summary>
            <p className="mt-3 leading-7 text-foreground/80">{item.a}</p>
          </details>)}
        </div>
      </section>

      <section id="shipping" className="scroll-mt-24 pt-14">
        <h2 className="font-display text-3xl font-semibold">Shipping & delivery</h2>
        <div className="mt-4 space-y-4 leading-8 text-foreground/85">
          <p>We deliver across Kenya. Delivery fees and times depend on your location.</p>
          <p>Not sure what it will cost or how long it will take to reach you? Send your location on {chat("Hello Scentlyn, I'd like to confirm the delivery fee and time to my area: ")} and we'll confirm both before you order.</p>
          <p>Choosing cash on delivery? Please have the exact amount ready when your order arrives.</p>
        </div>
      </section>

      <section id="returns" className="scroll-mt-24 pt-14">
        <h2 className="font-display text-3xl font-semibold">Returns</h2>
        <div className="mt-4 space-y-4 leading-8 text-foreground/85">
          <p>If your order arrives damaged, faulty or not what you ordered, contact us on {chat("Hello Scentlyn, there is a problem with my order. My order number is: ")} as soon as possible.</p>
          <p>Please include your order number and a clear photo of the item, and we'll sort it out with you.</p>
        </div>
      </section>
    </div>
  </div>;
}
