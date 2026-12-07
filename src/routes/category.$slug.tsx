import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { rankOptionsForSearch, scoreProductSearch, variantResultLabel } from "@/lib/product-search";
import { EmptyProducts, ProductCard, SearchOptionCard } from "@/components/storefront/product-card";
import { Button } from "@/components/ui/button";
import { getCategoryPage, type StoreProduct } from "@/lib/storefront.functions";
import { buildOptions } from "@/components/storefront/variant-showcase";
import { STOREFRONT_STALE_TIME } from "@/lib/storefront-cache-policy";
import { TypeFilter } from "@/components/storefront/type-filter";
import { buildTypeGroups, rememberShopPage, typeName } from "@/lib/storefront";

const searchSchema=z.object({category:z.string().optional(),subcategory:z.string().optional(),q:z.string().optional(),sort:z.enum(["featured","price-low","price-high","newest"]).catch("featured")});
const categoryQuery=(slug:string)=>queryOptions({queryKey:["category",slug],queryFn:()=>getCategoryPage({data:{slug}}),staleTime:STOREFRONT_STALE_TIME});
export const Route=createFileRoute("/category/$slug")({
  validateSearch:(search)=>searchSchema.parse(search),
  loader:({context,params})=>context.queryClient.ensureQueryData(categoryQuery(params.slug)),
  head:({params,loaderData})=>{const label=loaderData?.category.name??params.slug;return {meta:[{title:`${label} essentials — Scentlyn`},{name:"description",content:`Shop ${label.toLowerCase()} essentials from Scentlyn, delivered across Kenya.`},{property:"og:title",content:`${label} essentials — Scentlyn`},{property:"og:description",content:`Shop quality ${label.toLowerCase()} essentials delivered across Kenya.`},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}],links:[{rel:"canonical",href:`/category/${params.slug}`} ]}},
  component:CategoryPage,errorComponent:()=> <CategoryMessage title="This collection couldn't load"/>,notFoundComponent:()=> <CategoryMessage title="Collection not found"/>,
});
function CategoryPage(){
  const {slug}=Route.useParams();const search=Route.useSearch();const navigate=Route.useNavigate();
  const {data}=useSuspenseQuery(categoryQuery(slug));
  const [query, setQuery] = useState(search.q ?? "");
  useEffect(() => { setQuery(search.q ?? ""); }, [slug, search.q]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [debounced, setDebounced] = useState(query);
  useEffect(() => { const t = window.setTimeout(() => setDebounced(query), 200); return () => window.clearTimeout(t); }, [query]);
  // Remember this shop page so "Continue shopping" can come back to it.
  useEffect(()=>{rememberShopPage({kind:"category",slug,search:{sort:search.sort,...(search.category?{category:search.category}:{}),...(search.subcategory?{subcategory:search.subcategory}:{})}})},[slug,search.sort,search.category,search.subcategory]);
  if(!data)return <CategoryMessage title="Collection not found"/>;
  const isAll=slug==="all";
  const category=isAll?search.category:slug;
  const knownTypes=data.types.map((t)=>t.name);
  const type=typeName(search.subcategory,knownTypes)??undefined;
  const groups=buildTypeGroups(data.products,data.categories,data.types,isAll?undefined:slug);
  const catId=isAll?data.categories.find((c)=>c.slug===category)?.id:data.category.id;
  let products=data.products.filter((p)=>(!category||p.category_slugs?.includes(category))&&(!type||(catId&&p.category_id===catId&&typeName(p.subcategory,knownTypes)===type)));
  const matches=new Map(products.map((p)=>[p.id,scoreProductSearch(p,debounced,data.categories)] as const));
  products=products.filter((p)=>matches.get(p.id));
  const searching=debounced.trim().length>0;
  products=[...products].sort((a,b)=>searching&&search.sort==="featured"?(matches.get(b.id)?.score??0)-(matches.get(a.id)?.score??0):search.sort==="price-low"?a.base_price-b.base_price:search.sort==="price-high"?b.base_price-a.base_price:search.sort==="newest"?b.created_at.localeCompare(a.created_at):Number(b.is_featured)-Number(a.is_featured));
  // Similar products: other products of the same type (and main category) as the strongest matches, e.g. other pods when searching "ariel".
  const similarKey=(p:StoreProduct)=>{const t=typeName(p.subcategory,knownTypes);return t&&p.category_id?`${p.category_id}::${t}`:null;};
  const hitIds=new Set(products.map((p)=>p.id));
  const topScore=Math.max(0,...products.map((p)=>matches.get(p.id)?.score??0));
  const similarKeys=new Set(searching?products.filter((p)=>(matches.get(p.id)?.score??0)>=topScore*0.7).map(similarKey).filter((k):k is string=>k!==null):[]);
  const similar=searching&&similarKeys.size?data.products.filter((p)=>!hitIds.has(p.id)&&similarKeys.has(similarKey(p)??"")).sort((a,b)=>Number(b.is_featured)-Number(a.is_featured)||a.name.localeCompare(b.name)).slice(0,8):[];
  const similarLabel=[...new Set([...similarKeys].map((k)=>k.split("::")[1]!))].join(" & ").toLowerCase();
  const heading=isAll?(category?(data.categories.find((c)=>c.slug===category)?.name??data.category.name):data.category.name):data.category.name;
  const pick=(c?:string,t?:string)=>navigate({search:(prev)=>({...prev,category:isAll?c:undefined,subcategory:t})});
  return <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground"><Link to="/">Home</Link><span aria-hidden="true">/</span>{isAll?<Link to="/category/$slug" params={{slug:"all"}} search={{sort:"featured"}}>All products</Link>:<span>{data.category.name}</span>}{isAll&&category&&<><span aria-hidden="true">/</span><span>{heading}</span></>}{type&&<><span aria-hidden="true">/</span><span>{type}</span></>}</nav>
    <h1 className="mt-3 font-display text-4xl font-semibold sm:text-6xl">{type??heading}</h1>
    <div className="mt-5 grid gap-4 lg:mt-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <aside className={`min-w-0 lg:sticky lg:top-4 lg:self-start lg:block ${filtersOpen?"block":"hidden"}`}>
        <p className="mb-3 hidden text-xs font-bold uppercase lg:block">Shop by type</p>
        <TypeFilter groups={groups} category={category} type={type} onChange={pick}/>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" size="sm" className="lg:hidden" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen((v)=>!v)}><SlidersHorizontal/>Shop by type</Button>
          {searching?<button type="button" onClick={()=>navigate({search:(prev)=>({...prev,q:undefined})})} className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-semibold"><span className="truncate">“{debounced.trim()}”</span><X className="size-3.5 shrink-0" aria-label="Clear search"/></button>:<span className="hidden lg:block"/>}
          <div className="ml-auto flex items-center gap-2"><label htmlFor="product-sort" className="hidden text-xs font-bold uppercase sm:block">Sort by</label><select id="product-sort" name="productSort" value={search.sort} onChange={(event)=>navigate({search:(prev)=>({...prev,sort:event.target.value as typeof search.sort})})} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="featured">Featured</option><option value="price-low">Price: low</option><option value="price-high">Price: high</option><option value="newest">Newest</option></select></div>
        </div>
        <div className="mt-3" role="region" aria-label="Product results" aria-live="polite">
          {products.length ? searching ? (
            <div className="space-y-6">{products.map((product) => <SearchProductResults key={product.id} product={product} query={debounced} />)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{products.map((product) => <ProductCard key={product.id} product={product} match={searching ? matches.get(product.id) ?? null : null} />)}</div>
          ) : (
            <EmptyProducts title={searching ? "No products found" : type || category ? "Nothing matches this filter" : "This collection is arriving soon"} body={searching ? "Try fewer words, or browse a category from the list. You can also message us on WhatsApp and we'll help you find it." : type || category ? "Try another product type or view everything." : "Products will appear here as soon as they are published."} />
          )}
        </div>
        {similar.length>0&&<section className="mt-10 border-t border-border pt-6" aria-label="Similar products">
          <h2 className="font-display text-3xl font-semibold italic">Similar products</h2>
          <p className="mt-1 text-sm text-muted-foreground">More {similarLabel} you might like</p>
          <div className="mt-4 space-y-6">{similar.map((product) => <SearchProductResults key={product.id} product={product} query="" />)}</div>
        </section>}
      </div>
    </div>
  </div>}

function SearchProductResults({ product, query }: { product: StoreProduct; query: string }) {
  const grid = "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4";
  if (!product.variants.length) {
    return <div className={grid}><SearchOptionCard product={product} option={null} label={null} /></div>;
  }
  const options = rankOptionsForSearch(product, buildOptions(product), query);
  return <section aria-label={product.name}>
    <h2 className="mb-2 truncate font-display text-xl">{product.name}</h2>
    <div className={grid}>
      {options.map((option) => {
        const variant = option.variantId ? product.variants.find((item) => item.id === option.variantId) : null;
        return <SearchOptionCard key={option.id} product={product} option={option} label={variant ? variantResultLabel(variant) : option.label} />;
      })}
    </div>
  </section>;
}

function CategoryMessage({title}:{title:string}){return <div className="mx-auto max-w-xl px-5 py-24 text-center"><h1 className="font-display text-5xl">{title}</h1><Button className="mt-6" asChild><Link to="/">Return home</Link></Button></div>}
