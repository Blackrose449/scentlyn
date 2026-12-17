import type { StoreProduct } from "@/lib/storefront.functions";
import type { CartItem } from "../../lib/cart";
import { productPath } from "../../lib/storefront";
import { cleanSize, optionGroup, optionText, orderOptions } from "../../lib/product-options";

export type Option = {
  id: string;
  /** The value shoppers read: "22 washes", "450g", "Lavender". */
  label: string;
  /** Group name shown as a small prefix, only when it adds meaning (never the generic "Option"). */
  group: string | null;
  price: number;
  stock: number;
  image: string | null;
  variantId: string | null;
};

const SIZE_AT_END = /\s*[-–—]?\s*(?<![a-z0-9.,])(\d+(?:[.,]\d+)?\s*(?:sheets?|pcs?|pieces?|pods?|capsules?|tablets?|tabs?|wipes?|rolls?|packs?|kg|g|ml|l|litres?|liters?))\s*$/i;

/** Sellers type the main product's size into its name (e.g. "Dylon Colour Catcher 52 Sheets"). Split it out. */
export function splitBaseSize(name: string): { title: string; size: string | null } {
  const m = name.match(SIZE_AT_END);
  if (!m || !m[1] || m.index === undefined || m.index === 0) return { title: name, size: null };
  return { title: name.slice(0, m.index).trim(), size: m[1].trim().toLowerCase() };
}

/** Main product's size: the admin "Size / option" field first, else read from the end of the name. */
export function baseInfo(product: Pick<StoreProduct, "name" | "size_label">): { title: string; size: string | null } {
  const label = product.size_label ? cleanSize(product.size_label) : "";
  return label ? { title: product.name, size: label } : splitBaseSize(product.name);
}

/** The size to print under a product's name on listing cards: the admin size field, or its only option. */
export function cardSize(product: Pick<StoreProduct, "size_label" | "variants">): string | null {
  const label = product.size_label ? cleanSize(product.size_label) : "";
  if (label) return label;
  return product.variants.length === 1 ? cleanSize(product.variants[0]?.variant_value ?? "") || null : null;
}

/**
 * The main product's own size (when it has one) plus every variant, in saved order and then
 * smallest to largest. Each option shows the photo chosen for it in admin, else the main photo.
 */
export function buildOptions(product: StoreProduct): Option[] {
  const { size } = baseInfo(product);
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const main = product.images[0]?.url ?? null;
  const items: (Option & { order: number | null })[] = [];
  if (product.variants.length && size && !product.variants.some((v) => norm(v.variant_value) === norm(size))) {
    items.push({ id: "base", label: size, group: null, price: product.base_price, stock: product.stock_quantity ?? 0, image: main, variantId: null, order: null });
  }
  for (const v of product.variants) {
    const label = cleanSize(v.variant_value);
    const photo = v.image_id ? product.images.find((i) => i.id === v.image_id)?.url ?? null : null;
    items.push({ id: v.id, label, group: optionGroup(v.variant_type, label, product), price: v.price_override ?? product.base_price, stock: v.stock_quantity, image: photo ?? main, variantId: v.id, order: v.display_order ?? 0 });
  }
  return orderOptions(items).map(({ order: _order, ...option }) => option);
}

export const stockLabel = (stock: number) => (stock > 0 ? "In stock" : "Out of stock");

/** Products without options are sold against their own inventory, never unlimited stock. */
export function optionStock(product: Pick<StoreProduct, "stock_quantity">, option: Option | null): number {
  return option?.stock ?? product.stock_quantity ?? 0;
}

/** The cart line for one option (or the product itself when it has none). Null when it can't be added: nothing picked, out of stock, or a bad quantity. */
export function cartLineFor(product: StoreProduct, option: Option | null, quantity = 1): Omit<CartItem, "key"> | null {
  const options = buildOptions(product);
  if (options.length && !option) return null;
  const stock = optionStock(product, option);
  if (stock <= 0 || !Number.isInteger(quantity) || quantity < 1 || quantity > stock) return null;
  const { title } = baseInfo(product);
  return {
    productId: product.id, productSlug: productPath(product),
    name: options.length > 1 && options.some((o) => o.id === "base") ? title : product.name,
    brand: product.brand, image: option?.image ?? product.images[0]?.url ?? null,
    variantId: option?.variantId ?? null,
    // The same words the shopper saw on the card they added it from.
    variantLabel: option ? optionText(option) : cardSize(product),
    price: option?.price ?? product.base_price, quantity, maxQuantity: stock,
  };
}
