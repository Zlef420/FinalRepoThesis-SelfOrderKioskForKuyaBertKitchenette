import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api, money, usePolling } from "../lib/api";
import Receipt from "../components/Receipt";
import AddOrderModal from "../components/AddOrderModal";
import StaffFrame from "../components/staff/StaffFrame";
import Modal from "../components/staff/Modal";
import {
  businessDate,
  errorMessage,
  orderMatches,
  toCentavos,
} from "../components/staff/utils";

export default function CashierScreen() {
  const { user } = useAuth();
  const [date, setDate] = useState(businessDate);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("active");
  const [selectedId, setSelectedId] = useState(null);
  const [cash, setCash] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const { data, error, loading, refresh } = usePolling(
    `/orders${date ? `?date=${date}` : ""}`,
  );
  const orders = data || [];
  const selected = orders.find((order) => order.id === selectedId);
  const visible = orders.filter(
    (order) =>
      orderMatches(order, search) &&
      (filter === "all" ||
        (filter === "active" &&
          ["Waiting", "In Progress"].includes(order.status)) ||
        order.status === filter),
  );
  const activeCount = orders.filter((order) =>
    ["Waiting", "In Progress"].includes(order.status),
  ).length;
  const unpaid =
    selected?.paymentStatus === "Pending" &&
    !["Done", "Cancelled"].includes(selected?.status);
  const editable = selected && !["Done", "Cancelled"].includes(selected.status);
  const tendered = toCentavos(cash);
  const canPay = unpaid && tendered !== null && tendered >= selected.total;
  const disabled = busy || Boolean(error);

  function selectOrder(order) {
    setSelectedId(order.id);
    setCash("");
    setMessage("");
    setActionError("");
  }
  async function update(path, body, success, payment = false) {
    setBusy(true);
    setActionError("");
    setMessage("");
    try {
      const updated = await api(path, {
        method: payment ? "POST" : "PATCH",
        body,
      });
      setMessage(success);
      if (payment) {
        setCash("");
        setReceipt(updated);
      }
      await refresh();
    } catch (err) {
      setActionError(errorMessage(err));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  function changeStatus(status) {
    if (
      status === "Cancelled" &&
      !window.confirm(
        `Cancel unpaid order #${selected.number}? An administrator can reactivate it later.`,
      )
    )
      return;
    update(
      `/orders/${selected.id}/status`,
      { status },
      `Order #${selected.number} is now ${status.toLowerCase()}.`,
    );
  }
  function pay(event) {
    event.preventDefault();
    if (!canPay || disabled) return;
    update(
      `/orders/${selected.id}/pay`,
      { tendered, expectedTotal: selected.total },
      `Cash payment recorded for order #${selected.number}.`,
      true,
    );
  }
  return (
    <StaffFrame title="Orders & cashier">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-xl font-bold">
            {activeCount} active {activeCount === 1 ? "order" : "orders"}
          </h2>
          <p className="muted">
            Orders refresh automatically every few seconds.
          </p>
        </div>
        <button className="btn-secondary" disabled={busy} onClick={refresh}>
          Refresh orders
        </button>
      </div>
      {error && (
        <p className="error-box mb-4" role="alert">
          {errorMessage(error)} Displayed orders may be out of date. Reconnect
          to the restaurant server before making changes.
        </p>
      )}
      {actionError && (
        <p className="error-box mb-4" role="alert">
          {actionError}
        </p>
      )}
      {message && (
        <p
          className="mb-4 rounded-xl bg-green-50 p-4 text-green-800"
          role="status"
        >
          {message}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.2fr)] print:hidden">
        <section className="panel">
          <div className="space-y-3">
            <input
              type="search"
              className="field w-full"
              placeholder="Search order, item or status"
              aria-label="Search orders"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="flex flex-wrap gap-3">
              <label className="min-w-0 flex-1 text-sm font-medium">
                Order date
                <input
                  type="date"
                  className="field mt-1 w-full"
                  value={date}
                  disabled={busy}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setSelectedId(null);
                  }}
                />
              </label>
              <button
                className="btn-secondary self-end"
                disabled={busy}
                onClick={() => {
                  setDate("");
                  setSelectedId(null);
                }}
              >
                All dates
              </button>
            </div>
            <div
              className="flex flex-wrap gap-2"
              aria-label="Filter order status"
            >
              {[
                ["active", "Active"],
                ["all", "All"],
                ["Done", "Done"],
                ["Cancelled", "Cancelled"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={filter === value ? "btn" : "btn-secondary"}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-5 max-h-[65vh] space-y-3 overflow-y-auto pr-1">
            {loading && !data && (
              <p className="py-10 text-center text-stone-500">
                Loading orders…
              </p>
            )}
            {visible.map((order) => (
              <button
                type="button"
                key={order.id}
                disabled={busy}
                onClick={() => selectOrder(order)}
                aria-pressed={selectedId === order.id}
                className={`w-full rounded-xl border-2 p-4 text-left transition ${selectedId === order.id ? "border-orange-500 bg-orange-50" : "border-stone-100 bg-white hover:border-orange-200"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xl font-bold">#{order.number}</span>
                  <span className="font-bold">{money(order.total)}</span>
                </span>
                <span className="mt-1 block text-sm text-stone-500">
                  {order.diningOption} ·{" "}
                  {new Date(order.createdAt).toLocaleTimeString("en-PH", {
                    timeZone: "Asia/Manila",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                  {!date && ` · ${order.businessDate}`}
                </span>
                <span className="mt-3 flex flex-wrap gap-2">
                  <span className="badge">{order.status}</span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${order.paymentStatus === "Paid" ? "bg-green-100 text-green-800" : order.paymentStatus === "Pending" ? "bg-amber-100 text-amber-900" : "bg-stone-100 text-stone-500"}`}
                  >
                    {order.paymentStatus === "Pending"
                      ? "Awaiting cash"
                      : order.paymentStatus}
                  </span>
                </span>
              </button>
            ))}
            {!loading && !visible.length && (
              <p className="py-10 text-center text-stone-500">
                {error
                  ? "Orders are unavailable. Please reconnect and refresh."
                  : "No orders match these filters."}
              </p>
            )}
          </div>
        </section>
        <section className="space-y-5">
          {!selected ? (
            <div className="panel py-20 text-center">
              <h2 className="text-xl font-bold">Select an order</h2>
              <p className="muted mt-2">
                View items, track preparation and record a cash payment.
              </p>
            </div>
          ) : (
            <>
              <div className="panel">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-bold">
                      Order #{selected.number}
                    </h2>
                    <p className="muted">
                      {selected.diningOption} · {selected.businessDate}
                    </p>
                  </div>
                  <button
                    className="btn-secondary"
                    onClick={() => setReceipt(selected)}
                  >
                    View / print receipt
                  </button>
                </div>
                {selected.notes && (
                  <div className="mb-4 rounded-xl bg-amber-50 p-3 text-amber-900">
                    <strong>Customer note:</strong> {selected.notes}
                  </div>
                )}
                <p className="mb-3 text-sm text-stone-500">
                  Check an item when it has been prepared.
                </p>
                <div className="divide-y">
                  {selected.items.map((item) => (
                    <div
                      className="flex items-start justify-between gap-4 py-3"
                      key={item.id}
                    >
                      <label className="flex min-w-0 items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1 h-5 w-5 shrink-0 accent-orange-600"
                          checked={item.prepared}
                          disabled={disabled || !editable}
                          onChange={(event) =>
                            update(
                              `/orders/${selected.id}/items/${item.id}`,
                              { prepared: event.target.checked },
                              "Preparation updated.",
                            )
                          }
                        />
                        <span>
                          <span
                            className={`block font-semibold ${item.prepared ? "text-stone-500 line-through" : ""}`}
                          >
                            {item.quantity} × {item.name}
                          </span>
                          <span className="text-sm text-stone-500">
                            {money(item.price)} each
                            {item.prepared && " · Prepared"}
                          </span>
                        </span>
                      </label>
                      <span className="shrink-0 font-semibold">
                        {money(item.subtotal)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex justify-between border-t pt-4 text-xl font-bold">
                  <span>Total</span>
                  <span>{money(selected.total)}</span>
                </div>
                <div className="mt-5 flex flex-wrap items-end gap-3">
                  <label className="flex-1 font-medium">
                    Order status
                    <select
                      className="field mt-1 w-full"
                      value={selected.status}
                      disabled={disabled || selected.status === "Cancelled"}
                      onChange={(event) => changeStatus(event.target.value)}
                    >
                      <option value="Waiting">Waiting</option>
                      <option value="In Progress">In progress</option>
                      <option
                        value="Done"
                        disabled={selected.paymentStatus !== "Paid"}
                      >
                        Done (paid orders)
                      </option>
                      {selected.status === "Cancelled" && (
                        <option value="Cancelled">Cancelled</option>
                      )}
                    </select>
                  </label>
                  <button
                    className="btn-secondary"
                    disabled={disabled || !unpaid}
                    onClick={() => setAdding(true)}
                  >
                    + Add items
                  </button>
                  {user?.role === "admin" &&
                    (selected.status === "Cancelled" ? (
                      <button
                        className="btn-secondary"
                        disabled={disabled}
                        onClick={() => changeStatus("Waiting")}
                      >
                        Reactivate
                      </button>
                    ) : (
                      <button
                        className="btn-danger"
                        disabled={disabled || !unpaid}
                        onClick={() => changeStatus("Cancelled")}
                      >
                        Cancel order
                      </button>
                    ))}
                </div>
              </div>
              <div className="panel">
                <h3 className="mb-4 text-xl font-bold">Cash payment</h3>
                {selected.paymentStatus === "Paid" ? (
                  <div className="rounded-xl bg-green-50 p-4 text-green-900">
                    <p className="font-semibold">
                      Paid · {money(selected.payment?.amount ?? selected.total)}
                    </p>
                    <p className="mt-1 text-sm">
                      Cash received: {money(selected.payment?.tendered || 0)} ·
                      Change: {money(selected.payment?.change || 0)}
                    </p>
                    <button
                      className="btn-secondary mt-4"
                      onClick={() => setReceipt(selected)}
                    >
                      Print paid receipt
                    </button>
                  </div>
                ) : selected.status === "Cancelled" ? (
                  <p className="muted">
                    This order is cancelled. An administrator can reactivate it.
                  </p>
                ) : (
                  <form onSubmit={pay} className="space-y-4">
                    <div className="flex justify-between text-lg font-bold">
                      <span>Amount due</span>
                      <span>{money(selected.total)}</span>
                    </div>
                    <label className="block font-medium">
                      Cash received (₱)
                      <input
                        className="field mt-1 w-full text-lg"
                        type="number"
                        min={(selected.total / 100).toFixed(2)}
                        step="0.01"
                        inputMode="decimal"
                        value={cash}
                        required
                        disabled={disabled || !unpaid}
                        onChange={(event) => setCash(event.target.value)}
                        placeholder="0.00"
                      />
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={disabled || !unpaid}
                        onClick={() =>
                          setCash((selected.total / 100).toFixed(2))
                        }
                      >
                        Exact amount
                      </button>
                      <p className="text-lg font-bold">
                        Change:{" "}
                        {money(Math.max(0, (tendered || 0) - selected.total))}
                      </p>
                    </div>
                    {cash && !canPay && (
                      <p className="text-sm text-amber-800">
                        Enter cash covering the total, with no more than two
                        decimal places.
                      </p>
                    )}
                    <button
                      type="submit"
                      className="btn w-full"
                      disabled={disabled || !canPay}
                    >
                      {busy ? "Saving…" : "Record cash payment"}
                    </button>
                    <p className="text-sm text-stone-500">
                      Record payment only after collecting the cash. A receipt
                      is available after the server confirms payment.
                    </p>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>
      {adding && selected && (
        <AddOrderModal
          order={selected}
          onClose={() => {
            setAdding(false);
            refresh();
          }}
          onSaved={() => {
            setAdding(false);
            setCash("");
            setMessage("Items added to the order.");
            refresh();
          }}
        />
      )}
      {receipt && (
        <Modal
          title={`Receipt for order #${receipt.number}`}
          onClose={() => setReceipt(null)}
        >
          <Receipt order={receipt} />
          <button
            className="btn mt-5 w-full print:hidden"
            onClick={() => window.print()}
          >
            Print receipt
          </button>
        </Modal>
      )}
    </StaffFrame>
  );
}
