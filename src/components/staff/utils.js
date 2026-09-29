export const errorMessage = (error) =>
  error?.message || String(error || "Something went wrong. Please try again.");

export function businessDate() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type).value)
    .join("-");
}

export function toCentavos(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(value).trim())) return null;
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) ? amount : null;
}

export function orderMatches(order, search) {
  const text = [
    order.number,
    order.id,
    order.status,
    order.paymentStatus,
    order.diningOption,
    order.notes,
    ...order.items.map((item) => item.name),
  ]
    .join(" ")
    .toLowerCase();
  return text.includes(search.trim().toLowerCase());
}
