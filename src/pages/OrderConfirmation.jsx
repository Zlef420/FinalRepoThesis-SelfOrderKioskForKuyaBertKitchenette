import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, Printer } from "lucide-react";
import Header from "../components/Header";
import Receipt from "../components/Receipt";
import { usePolling } from "../lib/api";
import {
  readSession,
  removeSession,
  saveSession,
  validReceipt,
} from "../lib/storage";

export default function OrderConfirmation() {
  const location = useLocation();
  const [saved] = useState(() =>
    validReceipt(location.state?.order || readSession("kiosk-receipt", null)),
  );
  const { data, error } = usePolling(
    saved
      ? "/orders/" +
          saved.id +
          "?token=" +
          encodeURIComponent(saved.receiptToken)
      : null,
  );
  const order = data || saved;
  useEffect(() => {
    if (data) saveSession("kiosk-receipt", data);
  }, [data]);
  if (!order)
    return (
      <div className="app-shell">
        <Header />
        <main className="page text-center">
          <h1 className="page-title">No recent order</h1>
          <p className="muted my-4">
            Your order number will appear here after checkout.
          </p>
          <Link to="/home" className="btn">
            Browse menu
          </Link>
        </main>
      </div>
    );
  return (
    <div className="app-shell">
      <Header />
      <main className="page max-w-xl">
        <div className="text-center no-print">
          <span className="success-icon">
            <Check size={30} />
          </span>
          <h1 className="page-title mt-5">
            {order.status === "Cancelled"
              ? "Order cancelled"
              : order.paymentStatus === "Paid"
                ? "You’re all set."
                : "Your order is in!"}
          </h1>
          <p className="muted my-3">
            {order.status === "Cancelled"
              ? "Please speak to the cashier if you need help."
              : order.paymentStatus === "Paid"
                ? "Kitchen status: " + order.status
                : "Take your order number to the counter and pay with cash."}
          </p>
          {error && (
            <div className="error-box text-left my-4">
              Your order was saved. Live status is unavailable until the local
              connection returns.
            </div>
          )}
        </div>
        <Receipt order={order} />
        <div className="flex flex-wrap gap-3 mt-5 no-print">
          <button
            className="btn-secondary flex-1"
            onClick={() => window.print()}
          >
            <Printer size={18} />
            Print order slip
          </button>
          <Link
            className="btn flex-1"
            to="/"
            onClick={() => removeSession("kiosk-receipt")}
          >
            Start a new order
          </Link>
        </div>
      </main>
    </div>
  );
}
