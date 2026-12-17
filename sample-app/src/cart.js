// Cartly: a tiny shopping-cart helper.

/** Sum of price * quantity for every line. */
export function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

/**
 * Apply a percentage discount (0-100) to an amount.
 * BUG (sample issue #1): a discount above 100% makes the total negative.
 */
export function applyDiscount(amount, percent) {
  return round2(amount - (amount * percent) / 100);
}

/** Total after discount, plus shipping. */
export function total(items, { discountPercent = 0, shipping = 0 } = {}) {
  return round2(applyDiscount(subtotal(items), discountPercent) + shipping);
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}

/** Format an amount as a price string, e.g. 12.5 -> "$12.50". */
export function formatPrice(value) {
  return `$${value.toFixed(2)}`;
}
