/** Shared rules for how a product's sizes and options are named and ordered everywhere in the shop. */

const GENERIC_GROUPS = new Set(["option", "size", "packsize", "pack", "variant", "type", "default", "standard", "choice", "weight", "volume", "quantity"]);
const words = (text: string) => text.toLowerCase().replace(/color/g, "colour").split(/[^a-z0-9]+/).filter(Boolean).map((w) => w.replace(/s$/, ""));

export const cleanSize = (text: string) => text.trim().replace(/\s+/g, " ");

type GroupContext = { name: string; brand?: string | null; subcategory?: string | null; category?: { name: string } | null };

/**
 * The group name worth showing beside an option value, or null.
 * Hidden when it is generic ("Option", "Pack size"), when the value is already a size ("450g"),
 * or when it only repeats the product's own name, brand or type.
 */
export function optionGroup(type: string | null | undefined, value: string, product: GroupContext): string | null {
  const name = type ? cleanSize(type) : "";
  if (!name || /^\s*\d/.test(value)) return null;
  if (GENERIC_GROUPS.has(name.toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, ""))) return null;
  const known = new Set(words([product.name, product.brand, product.subcategory, product.category?.name].filter(Boolean).join(" ")));
  const own = words(name);
  if (!own.length || own.every((w) => known.has(w))) return null;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** One line of text for an option: "22 washes", or "Scent: Lavender" when the group name adds meaning. */
export const optionText = (option: { group: string | null; label: string }) => (option.group ? `${option.group}: ${option.label}` : option.label);

/** Tidies labels saved by earlier versions ("Option: 22 washes", "Pack Size: 33 washes") to the current format. */
export function cleanVariantLabel(label: string | null | undefined): string | null {
  const text = label ? cleanSize(label) : "";
  if (!text) return null;
  const m = /^([^:]{1,60}):\s*(.+)$/.exec(text);
  if (!m || !m[1] || !m[2]) return text;
  const generic = GENERIC_GROUPS.has(m[1].toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, ""));
  return generic || /^\d/.test(m[2]) ? m[2] : text;
}

/** The amount in a label, with kg and litres scaled so "450g" sorts before "1.57kg". Null when there is no number. */
export function sizeNumber(label: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*([a-z]+)?/i.exec(label);
  if (!m || !m[1]) return null;
  const n = Number.parseFloat(m[1].replace(",", "."));
  if (Number.isNaN(n)) return null;
  return /^(kg|kgs|kilo|kilos|kilograms?|l|lt|ltr|ltrs|litres?|liters?)$/i.test(m[2] ?? "") ? n * 1000 : n;
}

const byNumber = (a: number | null, b: number | null) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : a - b);

/**
 * Saved order first, then smallest to largest. `order` is null for the main product's own size,
 * which has no saved position and is slotted in by its number.
 */
export function orderOptions<T extends { label: string; order: number | null }>(items: T[]): T[] {
  const variants = items
    .filter((o) => o.order !== null)
    .map((o, i) => ({ o, i, n: sizeNumber(o.label) }))
    .sort((a, b) => (a.o.order ?? 0) - (b.o.order ?? 0) || byNumber(a.n, b.n) || a.i - b.i);
  const list = variants.map((v) => v.o);
  const base = items.find((o) => o.order === null);
  if (!base) return list;
  const n = sizeNumber(base.label);
  if (n === null || variants.every((v) => v.n === null)) return [base, ...list];
  const at = variants.findIndex((v) => v.n !== null && v.n > n);
  return at < 0 ? [...list, base] : [...list.slice(0, at), base, ...list.slice(at)];
}
