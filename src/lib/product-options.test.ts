import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanVariantLabel, optionGroup, orderOptions, sizeNumber } from "./product-options";
import { buildOptions, cardSize, cartLineFor } from "../components/storefront/variant-showcase";
import type { StoreProduct } from "./storefront.functions";

const variant = (id: string, variant_type: string, variant_value: string, display_order = 0, image_id: string | null = null) =>
  ({ id, product_id: "p", variant_type, variant_value, price_override: 1000, stock_quantity: 5, sku: null, display_order, image_id, created_at: "2026-01-01", updated_at: "2026-01-01" });
const product = (over: Partial<StoreProduct>): StoreProduct => ({
  id: "p", name: "Ariel 4in1 Pods", brand: "Ariel", category_id: null, extra_category_ids: [], subcategory: "Laundry Pods", description: null,
  base_price: 5300, size_label: null, stock_quantity: 4, is_featured: false, is_best_seller: false, status: "active", archived_at: null,
  created_at: "2026-01-01", updated_at: "2026-01-01", category: null, images: [], variants: [], category_slugs: [], ...over,
} as StoreProduct);
const images = [{ id: "i1", url: "main.jpg", display_order: 0 }, { id: "i2", url: "box33.jpg", display_order: 1 }, { id: "i3", url: "box22.jpg", display_order: 2 }];

test("a main size and one variant both show their size", () => {
  const options = buildOptions(product({ name: "Vanish Crystal White", size_label: "1.57kg", variants: [variant("a", "Option", "450g")] }));
  assert.deepEqual(options.map((o) => o.label), ["450g", "1.57kg"]);
  assert.deepEqual(options.map((o) => o.group), [null, null]);
});

test("options are ordered smallest to largest with the main size slotted in", () => {
  const options = buildOptions(product({ size_label: "50 washes", variants: [variant("b", "Pack Size", "33 washes"), variant("a", "Option", "22 washes")] }));
  assert.deepEqual(options.map((o) => o.label), ["22 washes", "33 washes", "50 washes"]);
});

test("a saved custom order wins over size order", () => {
  const options = buildOptions(product({ variants: [variant("a", "Size", "22 washes", 1), variant("b", "Size", "33 washes", 0)] }));
  assert.deepEqual(options.map((o) => o.label), ["33 washes", "22 washes"]);
});

test("each option uses its chosen photo, otherwise the main photo, never another option's", () => {
  const options = buildOptions(product({ size_label: "50 washes", images, variants: [variant("a", "Option", "22 washes", 0, "i3"), variant("b", "Option", "33 washes")] }));
  assert.deepEqual(options.map((o) => o.image), ["box22.jpg", "main.jpg", "main.jpg"]);
});

test("generic, size-like and name-echoing group names are hidden; meaningful ones are kept", () => {
  const p = { name: "Fairy Non Bio Laundry Pods", brand: "Fairy", subcategory: "Laundry Pods" };
  assert.equal(optionGroup("Option", "Lavender", p), null);
  assert.equal(optionGroup("Pack Size", "Lavender", p), null);
  assert.equal(optionGroup("Scent", "450g", p), null);
  assert.equal(optionGroup("fairy  Non Bio", "Lavender", p), null);
  assert.equal(optionGroup("scent", "Lavender", p), "Scent");
});

test("cart lines carry the same label as the card", () => {
  const p = product({ size_label: "50 washes", variants: [variant("a", "Option", "22 washes"), variant("b", "Pack Size", "33 washes")] });
  const options = buildOptions(p);
  assert.deepEqual(options.map((o) => cartLineFor(p, o)?.variantLabel), ["22 washes", "33 washes", "50 washes"]);
  assert.equal(cartLineFor(product({ size_label: "400ml" }), null)?.variantLabel, "400ml");
});

test("a product with only a main size shows it on cards", () => {
  assert.equal(cardSize(product({ size_label: " 22  washes " })), "22 washes");
  assert.equal(cardSize(product({ variants: [variant("a", "Pack Size", "30 washes")] })), "30 washes");
  assert.equal(cardSize(product({})), null);
});

test("labels saved by older versions are tidied", () => {
  assert.equal(cleanVariantLabel("Option: 22 washes"), "22 washes");
  assert.equal(cleanVariantLabel("Fairy Non Bio: 50 washes"), "50 washes");
  assert.equal(cleanVariantLabel("Scent: Lavender"), "Scent: Lavender");
  assert.equal(cleanVariantLabel(null), null);
});

test("sizes compare across units", () => {
  assert.ok((sizeNumber("450g") ?? 0) < (sizeNumber("1.57kg") ?? 0));
  assert.equal(sizeNumber("Lemon Fresh"), null);
  assert.deepEqual(orderOptions([{ label: "250g", order: null }, { label: "Lemon Fresh", order: 0 }]).map((o) => o.label), ["250g", "Lemon Fresh"]);
});
