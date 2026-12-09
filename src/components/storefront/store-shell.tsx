import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Menu, Search, Truck, ShieldCheck, CreditCard, Instagram, Facebook, MessageCircle, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shellQuery } from "@/lib/storefront-queries";
import { activeCategories, FALLBACK_CATEGORIES, settingText, type CategoryLink } from "@/lib/storefront";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCart } from "@/lib/cart";
import cartIconUrl from "@/assets/scentlyn-cart-icon.webp";
import wordmarkUrl from "@/assets/scentlyn-wordmark-560.webp";
import { SITE_DESCRIPTION } from "@/lib/site-identity";
import { openWhatsApp, whatsappLink } from "@/lib/whatsapp";
import { FloatingWhatsApp } from "@/components/storefront/whatsapp-button";
const cartIcon = { url: cartIconUrl };

function TikTokIcon() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-6"><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.08 2.7 1.62 4.24 1.58v3.12c-1.44.06-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>;
}

/** Categories come from the categories table (ordered, active only); fallback covers the load flash. */
function useCategoryLinks(): CategoryLink[] {
  const client = useQueryClient();
  const { data } = useQuery(shellQuery(client));
  if (data?.categories?.length) return activeCategories(data.categories).map((c) => ({ slug: c.slug, name: c.name }));
  return FALLBACK_CATEGORIES;
}

/** One search for the whole site: opens under the header, results always land on /category/all?q=… */
function HeaderSearch({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const current = useSearch({ strict: false }) as { q?: string };
  const [value, setValue] = useState(current.q ?? "");
  return <form role="search" className="border-b border-border bg-secondary px-4 pb-3" onSubmit={(event) => {
    event.preventDefault();
    void navigate({ to: "/category/$slug", params: { slug: "all" }, search: { sort: "featured", q: value.trim() || undefined } });
    onDone();
  }}>
    <div className="mx-auto flex max-w-7xl items-center gap-2">
      <label htmlFor="header-search" className="sr-only">Search products</label>
      <Input id="header-search" name="headerSearch" type="search" autoFocus value={value} onChange={(event) => setValue(event.target.value)} className="h-10 flex-1 bg-card"/>
      <Button type="submit" size="sm" className="h-10">Search</Button>
      <Button type="button" variant="ghost" size="icon" aria-label="Close search" onClick={onDone}><X/></Button>
    </div>
  </form>;
}

export function StoreHeader() {
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const links = useCategoryLinks();
  return <>
    <div className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2 text-[10px] font-semibold uppercase sm:grid sm:grid-cols-3 sm:text-xs">
        <span className="flex items-center gap-1.5 whitespace-nowrap sm:justify-start"><Truck className="size-3.5"/>Delivery across Kenya</span>
        <span className="hidden items-center justify-center gap-1.5 sm:flex"><ShieldCheck className="size-3.5"/>100% original products</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap sm:justify-end"><CreditCard className="size-3.5"/>Secure payments</span>
      </div>
    </div>
    <header className="border-b border-border bg-secondary">
      {/* Mobile: menu | logo | search + cart, equal side columns so the logo is truly centred. */}
      <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:px-4 lg:h-28 lg:grid-cols-[17rem_minmax(0,1fr)_14rem]">
        <Button variant="ghost" size="icon" className="justify-self-start lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu/></Button>
        <Link to="/" aria-label="Scentlyn home" className="justify-self-center lg:justify-self-start"><img src={wordmarkUrl} alt="Scentlyn" width={560} height={168} className="h-10 w-auto sm:h-12 lg:h-16" /></Link>
        <nav className="hidden items-center justify-center gap-9 lg:flex" aria-label="Main navigation">
          {links.map((link) => <Link key={link.slug} to="/category/$slug" params={{slug:link.slug}} search={{sort:"featured"}} className="text-xs font-bold uppercase text-primary transition-colors hover:text-accent" activeProps={{className:"text-accent"}}>{link.name}</Link>)}
        </nav>
        <div className="flex items-center justify-end gap-0.5">
          <Button variant="ghost" size="icon" aria-label="Search products" aria-expanded={searching} onClick={() => setSearching((v) => !v)}><Search/></Button>
          <Button variant="ghost" size="icon" aria-label={`Cart with ${count} items`} asChild className="relative">
            <Link to="/cart"><img src={cartIcon.url} alt="" aria-hidden="true" className="size-6 object-contain"/>{count > 0 && <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-accent text-[9px] font-bold text-accent-foreground">{count > 9 ? "9+" : count}</span>}</Link>
          </Button>
        </div>
      </div>
      {searching && <HeaderSearch onDone={() => setSearching(false)}/>}
    </header>
    {open && <div className="fixed inset-0 z-50 bg-foreground/30 lg:hidden" onClick={() => setOpen(false)}>
      <aside className="h-full w-[82%] max-w-xs bg-secondary p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between"><img src={wordmarkUrl} alt="Scentlyn" width={560} height={168} className="h-9 w-auto"/><Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close menu"><X/></Button></div>
        <nav className="mt-8 grid gap-1" aria-label="Mobile navigation">
          <Link to="/category/$slug" params={{slug:"all"}} search={{sort:"featured"}} onClick={() => setOpen(false)} className="border-b border-border py-3.5 font-display text-2xl">All products</Link>
          {links.map((link) => <Link key={link.slug} to="/category/$slug" params={{slug:link.slug}} search={{sort:"featured"}} onClick={() => setOpen(false)} className="border-b border-border py-3.5 font-display text-2xl">{link.name}</Link>)}
          <Link to="/our-story" onClick={() => setOpen(false)} className="py-3.5 font-display text-2xl">Our story</Link>
        </nav>
      </aside>
    </div>}
  </>;
}

export function StoreFooter() {
  const client = useQueryClient();
  const { data } = useQuery(shellQuery(client));
  const settings = data?.settings ?? {};
  const cats: CategoryLink[] = data?.categories?.length ? activeCategories(data.categories).map((c)=>({slug:c.slug,name:c.name})) : FALLBACK_CATEGORIES;
  const phone = settingText(settings,"store_phone"); const whatsapp = settingText(settings,"store_whatsapp");
  const hours = settingText(settings,"store_hours"); const email = settingText(settings,"store_email"); const address = settingText(settings,"store_address");
  const socials: { href: string; label: string; node: ReactNode; open?: () => void }[] = [
    { href: settingText(settings,"social_instagram"), label:"Instagram", node:<Instagram/> },
    { href: settingText(settings,"social_tiktok"), label:"TikTok", node:<TikTokIcon/> },
    { href: settingText(settings,"social_facebook"), label:"Facebook", node:<Facebook/> },
    { href: whatsapp ? whatsappLink(whatsapp) : "", label:"WhatsApp", node:<MessageCircle/>, open: () => openWhatsApp(whatsapp) },
  ];
  return <footer className="bg-primary text-primary-foreground">
    <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1.5fr]">
      <div><div className="font-display text-5xl font-semibold">Scentlyn</div><p className="mt-3 max-w-xs text-sm text-primary-foreground/75">{SITE_DESCRIPTION}</p><div className="mt-5 flex items-center gap-3">{socials.map((s)=> s.href ? <a key={s.label} href={s.href} target={s.open ? "_self" : "_blank"} rel="noreferrer" aria-label={s.label} onClick={s.open ? (event) => { event.preventDefault(); s.open?.(); } : undefined} className="hover:text-accent">{s.node}</a> : <span key={s.label} aria-label={s.label} className="opacity-60">{s.node}</span>)}</div></div>
      <FooterLinks title="Shop" links={cats}/>
      <div><h3 className="font-bold">Help</h3><ul className="mt-3 space-y-2 text-sm text-primary-foreground/75"><li><Link to="/help" hash="track" className="hover:text-primary-foreground">Track order</Link></li><li><Link to="/help" hash="faqs" className="hover:text-primary-foreground">FAQs</Link></li><li><Link to="/help" hash="shipping" className="hover:text-primary-foreground">Shipping & delivery</Link></li><li><Link to="/help" hash="returns" className="hover:text-primary-foreground">Returns</Link></li></ul></div>
      <div><h3 className="font-bold">About</h3><ul className="mt-3 space-y-2 text-sm text-primary-foreground/75"><li><Link to="/our-story" className="hover:text-primary-foreground">Our story</Link></li>{phone && <li><a href={`tel:${phone}`}>{phone}</a></li>}{email && <li><a href={`mailto:${email}`}>{email}</a></li>}{hours && <li>{hours}</li>}{address && <li>{address}</li>}</ul></div>
      <div><h3 className="font-bold">Join our community</h3><form className="mt-3 flex" onSubmit={(event) => event.preventDefault()}><label htmlFor="newsletter-email" className="sr-only">Email address</label><input id="newsletter-email" name="newsletterEmail" autoComplete="email" aria-label="Email address" type="email" placeholder="Your email address" className="min-w-0 flex-1 rounded-l-full bg-card px-4 py-2.5 text-sm text-card-foreground outline-none"/><Button type="submit" className="rounded-l-none rounded-r-full bg-accent text-accent-foreground hover:bg-accent/90">Join</Button></form><p className="mt-2 text-xs text-primary-foreground/65">Special offers, new arrivals and more.</p></div>
    </div>
    <div className="mx-auto flex max-w-7xl flex-col gap-2 border-t border-primary-foreground/20 px-5 py-5 text-xs text-primary-foreground/65 sm:flex-row sm:justify-between"><span>© 2026 Scentlyn. All rights reserved.</span><span>A fresher, brighter home awaits · Kenya 🇰🇪</span></div>
  </footer>;
}
function FooterLinks({title,links}:{title:string;links:CategoryLink[]}) { return <div><h3 className="font-bold">{title}</h3><ul className="mt-3 space-y-2 text-sm text-primary-foreground/75">{links.map((item)=><li key={item.slug}><Link to="/category/$slug" params={{slug:item.slug}} search={{sort:"featured"}} className="hover:text-primary-foreground">{item.name}</Link></li>)}</ul></div>; }

export function StoreLayout({children}:{children:React.ReactNode}) { return <div className="min-h-screen bg-background text-foreground"><StoreHeader/><main className="min-h-screen">{children}</main><StoreFooter/><StoreWhatsApp/></div>; }
function StoreWhatsApp() { const client = useQueryClient(); const { data } = useQuery(shellQuery(client)); return <FloatingWhatsApp number={settingText(data?.settings ?? {},"store_whatsapp")}/>; }
