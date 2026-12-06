import assert from "node:assert/strict";
import { test } from "node:test";
import { rankOptionsForSearch, rankVariantsForSearch, variantResultLabel } from "./product-search";

const ariel = { name: "Ariel Pods", brand: "Ariel", variants: [
  { id: "a", variant_type: "Pack size", variant_value: "22 washes" },
  { id: "b", variant_type: "Pack size", variant_value: "50 washes" },
  { id: "c", variant_type: "Pack size", variant_value: "33 washes" },
] };

test("brand search keeps saved variant order", () => {
  assert.deepEqual(rankVariantsForSearch(ariel, "ariel").map((v) => v.id), ["a", "b", "c"]);
});
test("variant search puts the named variant first and keeps the others", () => {
  assert.deepEqual(rankVariantsForSearch(ariel, "ariel 50 washes").map((v) => v.id), ["b", "a", "c"]);
});
test("variant labels include their type", () => {
  assert.equal(variantResultLabel({ variant_type: "Pack size", variant_value: "22 washes" }), "Pack size: 22 washes");
});
test("search includes the main product option as well as every variant", () => {
  const product = { ...ariel, size_label: "50 washes" };
  const options = [
    { id: "base", variantId: null },
    { id: "a", variantId: "a" },
    { id: "b", variantId: "b" },
    { id: "c", variantId: "c" },
  ];
  assert.deepEqual(rankOptionsForSearch(product, options, "ariel").map((option) => option.id), ["base", "a", "b", "c"]);
  assert.deepEqual(rankOptionsForSearch(product, options, "ariel 50 washes").map((option) => option.id), ["base", "a", "b", "c"]);
  assert.deepEqual(rankOptionsForSearch(product, options, "ariel 33 washes").map((option) => option.id), ["c", "base", "a", "b"]);
});
