import test from "node:test";
import assert from "node:assert/strict";
import { subtotal, applyDiscount, total, formatPrice } from "../src/cart.js";
import { isInStock, reserve } from "../src/inventory.js";

const items = [
  { sku: "mug", price: 10, quantity: 2 },
  { sku: "tea", price: 4.5, quantity: 1 }
];

test("subtotal sums price * quantity", () => {
  assert.equal(subtotal(items), 24.5);
});

test("applyDiscount reduces the amount", () => {
  assert.equal(applyDiscount(100, 10), 90);
});

test("total adds shipping after discount", () => {
  assert.equal(total(items, { discountPercent: 10, shipping: 5 }), 27.05);
});

test("formatPrice shows two decimals", () => {
  assert.equal(formatPrice(12.5), "$12.50");
});

test("stock checks and reservation", () => {
  const stock = { mug: 3, tea: 0 };
  assert.equal(isInStock(stock, "mug", 2), true);
  assert.equal(isInStock(stock, "tea", 1), false);
  assert.deepEqual(reserve(stock, [{ sku: "mug", quantity: 2 }]), { mug: 1, tea: 0 });
});
