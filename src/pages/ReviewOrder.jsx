import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Minus, Plus, Banknote, Check } from "lucide-react";
import Header from "../components/Header";
import { api, money, requestId } from "../lib/api";
import { readSession, removeSession, saveSession } from "../lib/storage";
import { useCart } from "../context/CartContext";

export default function ReviewOrder() {
  const {
    cartItems,
    setCartItems,
    setQuantity,
    clearCart,
    total,
    diningOption,
    setDiningOption,
  } = useCart();
  const [pending, setPending] = useState(() =>
    readSession("kiosk-pending-order", null),
  );
  const [notes, setNotes] = useState(
    () => readSession("kiosk-pending-order", null)?.notes || "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const navigate = useNavigate();
  const submit = async () => {
    if (inFlight.current || (!cartItems.length && !pending)) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const payload = pending || {
      requestId: requestId(),
      diningOption,
      notes: notes.trim(),
      items: cartItems.map((item) => ({
        productId: item.id,
        quantity: item.quantity,
      })),
      expectedTotal: total,
    };
    setPending(payload);
    if (!saveSession("kiosk-pending-order", payload)) {
      setError(
        "Enable browser storage before placing an order so it can be recovered safely if the connection drops.",
      );
      setPending(null);
      setBusy(false);
      inFlight.current = false;
      return;
    }
    try {
      const order = await api("/orders", { method: "POST", body: payload });
      saveSession("kiosk-receipt", order);
      removeSession("kiosk-pending-order");
      clearCart();
      navigate("/order-conf", { replace: true, state: { order } });
    } catch (err) {
      setError(err.message);
      // Keep exact payload/key on network failures: retry cannot create a second order.
      if ([400, 404, 409, 422].includes(err.status)) {
        removeSession("kiosk-pending-order");
        setPending(null);
        try {
          const latest = await api("/products");
          setCartItems((items) =>
            items.flatMap((item) => {
              const product = latest.find(
                (p) => p.id === item.id && p.available,
              );
              return product ? [{ ...product, quantity: item.quantity }] : [];
            }),
          );
        } catch {
          /* Keep the cart until the server can be reached. */
        }
      }
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };
  return (
    <div className="app-shell">
      <Header />
      <main className="page max-w-5xl">
        <Link
          to="/home"
          className={"back-link " + (pending ? "disabled-link" : "")}
          onClick={(e) => {
            if (pending) e.preventDefault();
          }}
        >
          <ArrowLeft size={17} />
          Back to menu
        </Link>
        <p className="eyebrow mt-7">ALMOST AT THE TABLE</p>
        <h1 className="page-title mb-8">A final look at your order.</h1>
        {error && (
          <div className="error-box mb-5" role="alert">
            {error}
          </div>
        )}
        {pending && (
          <div className="panel mb-5 bg-amber-50 border-amber-200">
            <strong>
              {busy ? "Sending your order…" : "Your order needs confirmation."}
            </strong>
            <p className="text-sm mt-1">
              {busy
                ? "Please wait for your order number."
                : "Use “Check / retry order” below. We will check the same request so it is not placed twice. Ask the cashier for help before starting another order."}
            </p>
          </div>
        )}
        {!cartItems.length && !pending ? (
          <div className="empty-state">
            <h2>Your order is empty.</h2>
            <Link to="/home" className="btn mt-4">
              Browse the menu
            </Link>
          </div>
        ) : (
          <div className="review-layout">
            <section className="panel">
              <h2 className="text-lg font-bold mb-4">Your picks</h2>
              <div className="divide-y divide-stone-100">
                {cartItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex justify-between items-center gap-4 py-5"
                  >
                    <div>
                      <h3 className="font-semibold">{item.name}</h3>
                      <p className="muted text-sm">{money(item.price)} each</p>
                    </div>
                    <div className="flex flex-wrap justify-end items-center gap-4">
                      <div className="quantity-control">
                        <button
                          disabled={!!pending}
                          aria-label={"Remove one " + item.name}
                          onClick={() =>
                            setQuantity(item.id, item.quantity - 1)
                          }
                        >
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          disabled={!!pending || item.quantity >= 99}
                          aria-label={"Add one " + item.name}
                          onClick={() =>
                            setQuantity(item.id, item.quantity + 1)
                          }
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <strong className="min-w-20 text-right">
                        {money(item.price * item.quantity)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
              <label
                className="block text-sm font-semibold mt-6"
                htmlFor="order-notes"
              >
                Anything we should know?
              </label>
              <textarea
                id="order-notes"
                disabled={!!pending}
                className="field mt-2"
                placeholder="Special requests (please also tell the staff about allergies)"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />
            </section>
            <aside className="panel h-fit">
              <h2 className="font-bold mb-4">Where are you eating?</h2>
              <div className="dining-toggle mb-6">
                {["Dine In", "Take Out"].map((option) => (
                  <button
                    key={option}
                    disabled={!!pending}
                    className={diningOption === option ? "active" : ""}
                    onClick={() => setDiningOption(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <div className="cash-method">
                <Banknote size={25} />
                <div>
                  <strong>Pay at the counter</strong>
                  <p>Cash · No online payment needed</p>
                </div>
                <Check size={18} />
              </div>
              <div className="cart-total">
                <span>Total</span>
                <strong>{money(pending?.expectedTotal ?? total)}</strong>
              </div>
              <button className="btn w-full" disabled={busy} onClick={submit}>
                {busy
                  ? "Placing your order…"
                  : pending
                    ? "Check / retry order"
                    : "Place order"}
              </button>
              <p className="text-xs text-stone-500 text-center mt-4">
                Your order number appears after the local server accepts your
                order.
              </p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
