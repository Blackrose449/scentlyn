import assert from "node:assert/strict";
import { test } from "node:test";
import { addCartItem, type CartItem } from "./cart";
import { optionStock } from "../components/storefront/variant-showcase";

const item: Omit<CartItem, "key"> = {
  productId: "kitchen-cleaner", productSlug: "kitchen-cleaner", name: "Kitchen cleaner",
  brand: null, image: null, variantId: null, variantLabel: null,
  price: 1000, quantity: 1, maxQuantity: 0,
};

test("a product without variants and zero stock cannot enter the cart", () => {
  const stock = optionStock({ stock_quantity: 0 }, null);
  assert.equal(stock, 0);
  assert.deepEqual(addCartItem([], { ...item, maxQuantity: stock }), []);
});

test("an out-of-stock variant cannot enter the cart even when the main product has stock", () => {
  const stock = optionStock({ stock_quantity: 5 }, { id: "variant", label: "750ml", group: null, price: 1000, stock: 0, image: null, variantId: "variant" });
  assert.equal(stock, 0);
  assert.deepEqual(addCartItem([], { ...item, variantId: "variant", maxQuantity: stock }), []);
});

test("an in-stock product without variants uses its own inventory limit", () => {
  const stock = optionStock({ stock_quantity: 2 }, null);
  const first = addCartItem([], { ...item, maxQuantity: stock });
  const repeated = addCartItem(first, { ...item, quantity: 3, maxQuantity: stock });
  assert.equal(first[0]?.quantity, 1);
  assert.equal(repeated[0]?.quantity, 2);
  assert.equal(repeated[0]?.maxQuantity, 2);
});

test("first additions cannot exceed stock or add a nonpositive quantity", () => {
  assert.equal(addCartItem([], { ...item, quantity: 5, maxQuantity: 2 })[0]?.quantity, 2);
  assert.deepEqual(addCartItem([], { ...item, quantity: 0, maxQuantity: 2 }), []);
});