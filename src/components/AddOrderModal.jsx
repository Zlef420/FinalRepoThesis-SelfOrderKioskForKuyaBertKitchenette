import { useRef, useState } from "react";
import { api, money, requestId, usePolling } from "../lib/api";
import Modal from "./staff/Modal";
import { errorMessage } from "./staff/utils";

export default function AddOrderModal({ order, onClose, onSaved }) {
  const { data, error, loading, refresh } = usePolling("/products", 10000);
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const submissionId = useRef(requestId());
  const submission = useRef(null);
  const products = data || [];
  const visible = products.filter(
    (product) =>
      product.available &&
      `${product.name} ${product.category}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const chosen = products.filter((product) => quantities[product.id] > 0);
  const total = chosen.reduce(
    (sum, product) => sum + product.price * quantities[product.id],
    0,
  );
  function change(product, quantity) {
    if (attempted) return;
    setQuantities((current) => ({
      ...current,
      [product.id]: Math.min(99, Math.max(0, quantity)),
    }));
  }
  async function add(event) {
    event.preventDefault();
    setActionError("");
    if (!submission.current && !chosen.length) {
      setActionError("Choose at least one item.");
      return;
    }
    if (!submission.current && chosen.some((product) => !product.available)) {
      setActionError(
        "A selected item is now unavailable. Close this dialog and choose again.",
      );
      return;
    }
    if (!submission.current)
      submission.current = {
        requestId: submissionId.current,
        items: chosen.map((product) => ({
          productId: product.id,
          quantity: quantities[product.id],
        })),
      };
    setBusy(true);
    setAttempted(true);
    try {
      const updated = await api(`/orders/${order.id}/items`, {
        method: "POST",
        body: submission.current,
      });
      onSaved(updated);
    } catch (err) {
      setActionError(
        `${errorMessage(err)} Retry sends the same request so items will not be added twice.`,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Add items to order #${order.number}`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={add}>
        <p className="mb-4 text-sm text-stone-500">
          Items can be added before payment. The server checks availability and
          calculates the final price.
        </p>
        {(error || actionError) && (
          <p className="error-box mb-4" role="alert">
            {actionError || errorMessage(error)}
          </p>
        )}
        <input
          className="field mb-4 w-full"
          type="search"
          placeholder="Search menu items"
          aria-label="Search items to add"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {loading && !data && <p className="muted">Loading menu…</p>}
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {visible.map((product) => (
            <div
              className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-3"
              key={product.id}
            >
              <div>
                <p className="font-semibold">{product.name}</p>
                <p className="text-sm text-stone-500">
                  {money(product.price)} · {product.category}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="btn-secondary"
                  aria-label={`Remove one ${product.name}`}
                  disabled={busy || attempted || !quantities[product.id]}
                  onClick={() =>
                    change(product, (quantities[product.id] || 0) - 1)
                  }
                >
                  −
                </button>
                <output
                  className="w-6 text-center font-semibold"
                  aria-label={`${product.name} quantity`}
                >
                  {quantities[product.id] || 0}
                </output>
                <button
                  type="button"
                  className="btn-secondary"
                  aria-label={`Add one ${product.name}`}
                  disabled={busy || attempted || quantities[product.id] >= 99}
                  onClick={() =>
                    change(product, (quantities[product.id] || 0) + 1)
                  }
                >
                  +
                </button>
              </div>
            </div>
          ))}
          {!loading && !error && !visible.length && (
            <p className="py-6 text-center text-stone-500">
              No available items match.
            </p>
          )}
        </div>
        {chosen.length > 0 && (
          <div className="mt-4 border-t pt-4">
            <p className="font-semibold">To add</p>
            {chosen.map((product) => (
              <p
                className="flex justify-between gap-4 text-sm"
                key={product.id}
              >
                <span>
                  {quantities[product.id]} × {product.name}
                </span>
                <span>{money(product.price * quantities[product.id])}</span>
              </p>
            ))}
          </div>
        )}
        <div className="my-4 flex justify-between text-lg font-bold">
          <span>Additional total</span>
          <span>{money(total)}</span>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={refresh}
          >
            Refresh menu
          </button>
          <button
            type="submit"
            className="btn flex-1"
            disabled={busy || Boolean(error) || (!attempted && !chosen.length)}
          >
            {busy
              ? "Adding items…"
              : attempted
                ? "Retry same request"
                : "Add to unpaid order"}
          </button>
        </div>
        {attempted && actionError && (
          <p className="mt-3 text-sm text-stone-500">
            Selections are locked for a safe retry. If you close this dialog,
            review the order before adding items again.
          </p>
        )}
      </form>
    </Modal>
  );
}
