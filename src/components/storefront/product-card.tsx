import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Check, ImageIcon } from "lucide-react";
import { useCart } from "@/lib/cart";
import { cardSize, cartLineFor, optionStock, stockLabel, type Option } from "@/components/storefront/variant-showcase";
import { Button } from "@/components/ui/button";
import type { StoreProduct } from "@/lib/storefront.functions";
import { money, productCardPrice, productPath, stockFor } from "@/lib/storefront";

export type CardMatch = { variantId: string | null; variantLabel: string | null; price: number | null; stock?: number | null };
export function ProductCard({product,match}:{product:StoreProduct;match?:CardMatch|null}) {
  const path = productPath(product); const image = product.images[0]?.url ?? null; const stock = match?.stock !== undefined ? match.stock : stockFor(product); const size = cardSize(product);
  return <Link to="/product/$slug" params={{slug:path}} search={match?.variantId?{variant:match.variantId}:{}} aria-label={`View product: ${product.name}`} className="block h-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><article className="group flex h-full min-w-0 flex-col bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md">
    <div className="relative block aspect-[4/3] overflow-hidden bg-product">
      {image ? <img src={image} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-[1.03]"/> : <div className="grid h-full place-items-center text-muted-foreground"><ImageIcon className="size-10"/><span className="sr-only">Image coming soon</span></div>}
      <div className="absolute left-2 top-2 flex flex-col items-start gap-1">{product.is_best_seller && <span className="bg-accent px-2 py-1 text-[10px] font-bold uppercase text-accent-foreground">Best seller</span>}{stock === 0 && <span className="bg-destructive/10 px-2 py-1 text-[10px] font-bold uppercase text-destructive">Out of stock</span>}</div>
    </div>
    <div className="flex flex-1 flex-col px-1 pb-1 pt-3"><p className="truncate text-[11px] font-bold uppercase text-muted-foreground">{product.brand ?? "Scentlyn pick"}</p><span className="mt-1 line-clamp-2 min-h-10 text-sm font-medium leading-5 hover:underline">{product.name}</span>{match?.variantLabel?<p className="mt-1 truncate text-xs font-semibold text-accent">{match.variantLabel}</p>:size&&<p className="mt-1 truncate text-xs font-semibold text-muted-foreground">{size}</p>}<p className="mt-auto pt-2 font-bold">{money(match?.price??productCardPrice(product))}</p>
      <Button className="mt-3 w-full" asChild><span>View product <ArrowRight/></span></Button>
    </div>
  </article></Link>;
}

/** One sellable option in search results: opens its product page highlighted on that option, or goes straight into the cart. */
export function SearchOptionCard({product,option}:{product:StoreProduct;option:Option|null}) {
  const label=option?.label??cardSize(product); const group=option?.group??null;
  const cart=useCart(); const [added,setAdded]=useState(false);
  useEffect(()=>{if(!added)return;const t=window.setTimeout(()=>setAdded(false),1600);return ()=>window.clearTimeout(t);},[added]);
  const stock=optionStock(product,option); const out=stock<=0; const line=cartLineFor(product,option);
  const image=option?.image??product.images[0]?.url??null; const price=option?.price??product.base_price;
  return <article className="flex h-full min-w-0 flex-col bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md">
    <Link to="/product/$slug" params={{slug:productPath(product)}} search={option?.variantId?{variant:option.id}:{}} aria-label={`View ${product.name}${label?`, ${label}`:""}`} className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div className="relative aspect-[4/3] overflow-hidden bg-product">
        {image?<img src={image} alt={`${product.name}${label?` ${label}`:""}`} loading="lazy" decoding="async" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-[1.03]"/>:<div className="grid h-full place-items-center text-muted-foreground"><ImageIcon className="size-10"/><span className="sr-only">Image coming soon</span></div>}
        {out&&<span className="absolute left-2 top-2 bg-destructive/10 px-2 py-1 text-[10px] font-bold uppercase text-destructive">Out of stock</span>}
      </div>
      <p className="mt-3 truncate text-[11px] font-bold uppercase text-muted-foreground">{product.brand??"Scentlyn pick"}</p>
      <span className="mt-1 line-clamp-2 min-h-10 text-sm font-medium leading-5 group-hover:underline">{product.name}</span>
      {label&&<p className="mt-1 truncate text-xs font-semibold text-accent">{group&&<span className="font-normal text-muted-foreground">{group} </span>}{label}</p>}
    </Link>
    <div className="mt-auto px-1 pb-1">
      <p className="mt-2 font-bold">{money(price)}</p>
      <p className={`text-[11px] ${out?"text-destructive":"text-muted-foreground"}`}>{stockLabel(stock)}</p>
      <Button className="mt-3 w-full" disabled={!line} onClick={()=>{if(line){cart.addItem(line);setAdded(true);}}}>{added?<><Check/>Added</>:out?"Out of stock":"Add to cart"}</Button>
    </div>
  </article>;
}

export function ProductGridSkeleton({count=5}:{count?:number}) { return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({length:count}).map((_,i)=><div key={i} className="bg-card p-3"><div className="aspect-[4/3] animate-pulse bg-muted"/><div className="mt-3 h-3 w-1/3 animate-pulse bg-muted"/><div className="mt-2 h-4 w-4/5 animate-pulse bg-muted"/><div className="mt-4 h-9 animate-pulse bg-muted"/></div>)}</div>; }

export function EmptyProducts({title="Fresh finds are coming soon",body="This collection is being prepared. Please check back shortly."}:{title?:string;body?:string}) { return <div className="border border-dashed border-border bg-card px-6 py-14 text-center"><ImageIcon className="mx-auto size-9 text-accent"/><h2 className="mt-4 font-display text-3xl">{title}</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p></div>; }
