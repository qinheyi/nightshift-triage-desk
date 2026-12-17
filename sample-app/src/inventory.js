// Stock checks for Cartly.

export function isInStock(stock, sku, quantity) {
  const available = stock[sku] ?? 0;
  return available >= quantity;
}

/** Remove purchased quantities from the stock map and return a new map. */
export function reserve(stock, items) {
  const next = { ...stock };
  for (const item of items) {
    next[item.sku] = (next[item.sku] ?? 0) - item.quantity;
  }
  return next;
}
