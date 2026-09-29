import { useState } from "react";
import { money, usePolling } from "../../lib/api";
import Receipt from "../Receipt";
import Modal from "./Modal";
import { businessDate, errorMessage, orderMatches } from "./utils";

export default function OrderHistory({ paymentsOnly = false }) {
  const [date, setDate] = useState(businessDate);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const { data, error, loading, refresh } = usePolling(
    `/orders${date ? `?date=${date}` : ""}`,
    10000,
  );
  const orders = (data || []).filter(
    (order) =>
      (!paymentsOnly || order.paymentStatus === "Paid") &&
      orderMatches(order, search),
  );
  const selected = (data || []).find((order) => order.id === selectedId);
  const paidTotal = orders.reduce(
    (total, order) => total + (order.payment?.amount || 0),
    0,
  );
  return (
    <section>
      <div className="mb-5 print:hidden">
        <h2 className="text-2xl font-bold">
          {paymentsOnly ? "Payment history" : "Order history"}
        </h2>
        <p className="muted">
          Review orders and reprint receipts. Dates use Philippine time.
        </p>
      </div>
      <div className="panel mb-5 flex flex-wrap items-end gap-4 print:hidden">
        <label className="min-w-52 flex-1 font-medium">
          Search
          <input
            type="search"
            className="field mt-1 w-full"
            placeholder="Order number, item or status"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="font-medium">
          Order date
          <input
            type="date"
            className="field mt-1 block"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setSelectedId(null);
            }}
          />
        </label>
        <button
          className="btn-secondary"
          onClick={() => {
            setDate("");
            setSelectedId(null);
          }}
        >
          All dates
        </button>
        <button className="btn-secondary" onClick={refresh}>
          Refresh
        </button>
      </div>
      {error && (
        <p className="error-box mb-4" role="alert">
          {errorMessage(error)} Any displayed records may be out of date.
        </p>
      )}
      <div className="mb-5 flex flex-wrap gap-4 print:hidden">
        <span className="badge">
          {orders.length} {paymentsOnly ? "payments" : "orders"}
        </span>
        <span className="badge">Cash received: {money(paidTotal)}</span>
      </div>
      {loading && !data ? (
        <p className="panel muted">Loading records…</p>
      ) : (
        <div className="panel overflow-x-auto print:hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-stone-500">
                <th className="p-3">Order</th>
                <th className="p-3">Date & time</th>
                <th className="p-3">Total</th>
                <th className="p-3">Payment</th>
                <th className="p-3">Order status</th>
                <th className="p-3">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr className="border-b last:border-0" key={order.id}>
                  <td className="p-3 font-bold">
                    #{order.number}
                    <span className="block font-normal text-stone-500">
                      {order.diningOption}
                    </span>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {new Date(order.createdAt).toLocaleString("en-PH", {
                      timeZone: "Asia/Manila",
                    })}
                  </td>
                  <td className="p-3 whitespace-nowrap font-semibold">
                    {money(order.total)}
                  </td>
                  <td className="p-3">{order.paymentStatus}</td>
                  <td className="p-3">{order.status}</td>
                  <td className="p-3">
                    <button
                      className="btn-secondary whitespace-nowrap"
                      onClick={() => setSelectedId(order.id)}
                    >
                      View receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!orders.length && (
            <p className="py-10 text-center text-stone-500">
              {error
                ? "Records are unavailable. Reconnect and refresh."
                : "No records match these filters."}
            </p>
          )}
        </div>
      )}
      {selected && (
        <Modal
          title={`Order #${selected.number}`}
          onClose={() => setSelectedId(null)}
        >
          <Receipt order={selected} />
          <button
            className="btn mt-5 w-full print:hidden"
            onClick={() => window.print()}
          >
            Print receipt
          </button>
        </Modal>
      )}
    </section>
  );
}
