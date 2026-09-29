import { money } from "../lib/api";

export default function Receipt({ order }) {
  if (!order) return null;
  return (
    <section className="receipt">
      <div className="text-center mb-5">
        <h2 className="text-xl font-bold">Kuya Bert’s Kitchenette</h2>
        <p className="text-sm">
          {order.paymentStatus === "Paid"
            ? "Payment receipt"
            : "Order slip — payment pending"}
        </p>
        <p className="text-3xl font-bold my-3">
          #{String(order.number).padStart(3, "0")}
        </p>
        <p>{order.diningOption}</p>
        <p className="text-xs mt-1">
          {new Date(order.createdAt).toLocaleString("en-PH", {
            timeZone: "Asia/Manila",
          })}
        </p>
      </div>
      <div className="border-y border-dashed border-stone-300 py-3 space-y-3">
        {order.items.map((item) => (
          <div key={item.id} className="flex justify-between gap-5">
            <div>
              {item.quantity} × {item.name}
              <p className="text-xs text-stone-500">{money(item.price)} each</p>
            </div>
            <span className="whitespace-nowrap">{money(item.subtotal)}</span>
          </div>
        ))}
      </div>
      {order.notes && (
        <p className="text-sm mt-3 whitespace-pre-wrap break-words">
          Notes: {order.notes}
        </p>
      )}
      <div className="flex justify-between font-bold text-lg my-4">
        <span>Total</span>
        <span>{money(order.total)}</span>
      </div>
      <p className="text-sm">
        Payment: {order.paymentStatus}
        {order.payment ? " · Cash" : ""}
      </p>
      {order.payment && (
        <div className="text-sm space-y-1 mt-2">
          <div className="flex justify-between">
            <span>Cash received</span>
            <span>{money(order.payment.tendered)}</span>
          </div>
          <div className="flex justify-between">
            <span>Change</span>
            <span>{money(order.payment.change)}</span>
          </div>
        </div>
      )}
      <p className="mt-5 text-center text-xs text-stone-500">
        Order reference: {order.id}
        <br />
        Thank you for dining with us!
      </p>
    </section>
  );
}
