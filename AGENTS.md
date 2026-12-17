<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Catalogue search filters already-loaded rows client-side across names, category placements, descriptions and variant labels so typing never waits for network reads.
- Product-save validation accepts omitted optional size labels from older editors without clearing existing values; keep its browser-safe schema independently regression-tested.
- All storefront listings reuse ProductCard as one whole-card product link without nested interactive controls; cart mutations belong on the product page so variant counts never change catalogue navigation.
- Product-page availability and cart limits use the selected option's stock or product-level stock when no options exist; reject zero-stock additions in the cart as well so missing variants never imply unlimited inventory.
- Keep shared brand icons and WebSite identity in the root head, with page-specific sharing metadata on leaf routes so page previews never inherit the wrong image. Generate all public icon sizes from the uploaded logo and version root icon URLs when replacing them to avoid stale browser icons.
- Form controls use explicit IDs/names and associated labels; repeated editor fields use LabeledField with React useId so identifiers stay unique through SSR hydration. LabeledSwitch owns a labelled native checkbox; checkout uses an accessible labelled delivery-area menu and native payment radios.
- Public home/product/category queries and catalogue-row reuse share a five-minute freshness window; recommendations never block purchasing, while checkout validates live prices and stock.
- Shared storefront navigation loads categories/contact settings in the root loader rather than after mount; fonts ship as local Latin variable assets to remove third-party stylesheet waits.
- Reserve at least a viewport of storefront main content and provide a route pending skeleton so streaming or delayed page reads never bring the footer into the opening screen.
- Router scroll restoration owns page positioning; never scroll product content after its first paint, which causes visible jumps.
- Hydrate the request-scoped QueryClient through router SSR Query integration; preserve the root provider so storefront data is reused without hydration mismatches or duplicate initial fetches.
- Keep homepage product reads scoped to featured cards and live campaign references, use compressed bundled storefront media, and preload only the homepage's main image to reduce downloads without caching private checkout data.
- The `categories` and `product_types` tables are the single source of truth for storefront navigation and the "Shop by type" filter — never hard-code category lists in components; a pre-render fallback list exists only to avoid a header flash.
- `products.category_id` is the main category and `extra_category_ids` holds optional extra placements. A product appears in its main and extra categories, but product types (subcategories) only count under the main category.
- Option names, order and photos come only from src/lib/product-options.ts and buildOptions: cards, product page, search, cart and checkout show the bare value ("22 washes"), with a group name only when it adds meaning. `display_order` 0 on every variant means automatic smallest-to-largest (main size slotted in by number); non-zero is the owner's custom order. A variant shows its `image_id` photo, else the main photo, never a photo by upload position.
- Checkout creates the customer, order, line items, and stock deductions in one database transaction so partial orders and overselling cannot occur.
- Online payment starts only after the order is saved; payment failures must leave that order accessible with a retry path rather than inviting duplicate checkout submissions.
- Checkout retries reuse a browser-scoped attempt key enforced by an advisory transaction lock, preventing duplicate order creation after delayed responses.
- Online payment methods share a server-only Pesapal initiation helper so checkout and retries use the same provider and verified IPN path; legacy Till orders retain their receipt flow.
- Guest order reads and mutations require an HttpOnly browser cookie matching the saved checkout key; an order ID alone is never authorization.
- Preserve checkout metadata across payment changes; callbacks must match the stored tracking ID, merchant reference, exact amount and currency, and must not downgrade paid or fulfilled orders.
- Shop search ranks with scoreProductSearch (unit-normalised tokens, light typo tolerance); results deep-link with ?variant= so the product page highlights the matched option.
- WhatsApp links come only from src/lib/whatsapp.ts; product pages publish their topic to the floating button through its small store so the number/message logic exists once.
- WhatsApp chats open through openWhatsApp without a new tab: phones use the native whatsapp:// chat link to skip WhatsApp's web landing page, while desktop uses wa.me; never use window.open or target=_blank because in-app browsers block pop-ups.
