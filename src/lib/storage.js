export function readSession(key, fallback) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function saveSession(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function removeSession(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Storage may be disabled. */
  }
}

const uuid = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const cents = (value) => Number.isSafeInteger(value) && value >= 0;

export function validCart(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) =>
      item &&
      uuid(item.id) &&
      cents(item.price) &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0 &&
      item.quantity <= 99 &&
      typeof item.name === "string",
  );
}

export function validReceipt(order) {
  return order &&
    uuid(order.id) &&
    typeof order.receiptToken === "string" &&
    /^[a-f0-9]{64}$/.test(order.receiptToken) &&
    Number.isInteger(order.number) &&
    Number.isFinite(Date.parse(order.createdAt)) &&
    cents(order.total) &&
    Array.isArray(order.items) &&
    order.items.every(
      (item) =>
        item &&
        uuid(item.id) &&
        typeof item.name === "string" &&
        cents(item.price) &&
        cents(item.subtotal) &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0,
    )
    ? order
    : null;
}
