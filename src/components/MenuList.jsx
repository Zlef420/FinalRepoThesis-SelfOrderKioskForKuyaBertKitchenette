import { useState } from "react";
import { api, money, uploadImage, usePolling } from "../lib/api";
import Modal from "./staff/Modal";
import { errorMessage, toCentavos } from "./staff/utils";

function ProductEditor({ product, onClose, onSaved }) {
  const [form, setForm] = useState(
    product
      ? { ...product, price: (product.price / 100).toFixed(2) }
      : {
          name: "",
          description: "",
          category: "Meals",
          price: "",
          image: "",
          available: true,
        },
  );
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function save(event) {
    event.preventDefault();
    setError("");
    const price = toCentavos(form.price);
    if (price === null) {
      setError(
        "Enter a nonnegative price with no more than two decimal places.",
      );
      return;
    }
    setBusy(true);
    try {
      const image = file ? await uploadImage(file) : form.image;
      await api(product ? `/products/${product.id}` : "/products", {
        method: product ? "PATCH" : "POST",
        body: {
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim(),
          price,
          image,
          available: form.available,
        },
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={product ? "Edit menu item" : "Add menu item"}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={save} className="space-y-4">
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
        <label className="block font-medium">
          Name
          <input
            className="field mt-1 w-full"
            required
            maxLength={120}
            value={form.name}
            onChange={(event) => set("name", event.target.value)}
            disabled={busy}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block font-medium">
            Category
            <input
              className="field mt-1 w-full"
              required
              maxLength={80}
              value={form.category}
              onChange={(event) => set("category", event.target.value)}
              disabled={busy}
            />
          </label>
          <label className="block font-medium">
            Price (₱)
            <input
              className="field mt-1 w-full"
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              required
              value={form.price}
              onChange={(event) => set("price", event.target.value)}
              disabled={busy}
            />
          </label>
        </div>
        <label className="block font-medium">
          Description
          <textarea
            className="field mt-1 w-full"
            rows={3}
            maxLength={1000}
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
            disabled={busy}
          />
        </label>
        <div>
          {form.image && !file && (
            <img
              src={form.image}
              alt="Current menu item"
              className="mb-3 h-28 w-28 rounded-xl object-cover"
            />
          )}
          <label className="block font-medium">
            Photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="field mt-1 w-full text-sm"
              disabled={busy}
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
          <p className="mt-1 text-sm text-stone-500">
            JPEG, PNG or WebP, up to 5 MB. Stored on this restaurant&apos;s
            server.
          </p>
          {form.image && (
            <button
              type="button"
              className="mt-2 text-sm font-medium text-red-700 underline"
              disabled={busy}
              onClick={() => set("image", "")}
            >
              Remove current photo
            </button>
          )}
        </div>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 accent-orange-600"
            checked={form.available}
            onChange={(event) => set("available", event.target.checked)}
            disabled={busy}
          />
          Available to order
        </label>
        <button type="submit" className="btn w-full" disabled={busy}>
          {busy ? "Saving…" : "Save menu item"}
        </button>
      </form>
    </Modal>
  );
}

export default function MenuList() {
  const { data, error, loading, refresh } = usePolling("/products", 10000);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const products = (data || []).filter((item) =>
    `${item.name} ${item.category}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  async function changeProduct(product, remove = false) {
    if (
      remove &&
      !window.confirm(
        `Remove ${product.name} from the menu? Existing order records will be kept.`,
      )
    )
      return;
    setBusy(product.id);
    setActionError("");
    setMessage("");
    try {
      await api(
        `/products/${product.id}`,
        remove
          ? { method: "DELETE", body: {} }
          : {
              method: "PATCH",
              body: { available: !product.available },
            },
      );
      setMessage(remove ? "Menu item removed." : "Availability updated.");
      await refresh();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Your menu</h2>
          <p className="muted">
            Manage prices, photos and what customers can order.
          </p>
        </div>
        <button
          className="btn"
          onClick={() => {
            setEditor({ product: null });
            setMessage("");
          }}
        >
          + Add menu item
        </button>
      </div>
      <div className="mb-5 flex gap-3">
        <input
          type="search"
          aria-label="Search menu"
          placeholder="Search name or category"
          className="field w-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="btn-secondary" onClick={refresh}>
          Refresh
        </button>
      </div>
      {(error || actionError) && (
        <p className="error-box mb-4" role="alert">
          {actionError || errorMessage(error)}
          {error && " Changes require a connection to the restaurant server."}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-green-50 p-3 text-green-800"
        >
          {message}
        </p>
      )}
      {loading && !data && <p className="panel muted">Loading the menu…</p>}
      {!loading && !error && products.length === 0 && (
        <p className="panel muted">
          {search
            ? "No items match your search."
            : "Your menu is empty. Add your first item above."}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {products.map((product) => (
          <article key={product.id} className="panel overflow-hidden">
            <div className="flex items-start gap-4">
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="h-24 w-24 rounded-xl bg-orange-50 object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-sm text-orange-800">
                  No photo
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-orange-700">
                  {product.category}
                </p>
                <h3 className="break-words text-lg font-bold">
                  {product.name}
                </h3>
                <p className="mt-1 font-semibold">{money(product.price)}</p>
                <span
                  className={`text-sm ${product.available ? "text-green-700" : "text-stone-500"}`}
                >
                  {product.available ? "Available" : "Unavailable"}
                </span>
              </div>
            </div>
            {product.description && (
              <p className="mt-3 text-sm text-stone-600 break-words">
                {product.description}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className="btn-secondary"
                disabled={busy !== null || Boolean(error)}
                onClick={() => setEditor({ product })}
              >
                Edit
              </button>
              <button
                className="btn-secondary"
                disabled={busy !== null || Boolean(error)}
                onClick={() => changeProduct(product)}
              >
                {busy === product.id
                  ? "Saving…"
                  : product.available
                    ? "Mark unavailable"
                    : "Make available"}
              </button>
              <button
                className="btn-danger"
                disabled={busy !== null || Boolean(error)}
                onClick={() => changeProduct(product, true)}
              >
                Remove
              </button>
            </div>
          </article>
        ))}
      </div>
      {editor && (
        <ProductEditor
          product={editor.product}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            setMessage("Menu item saved.");
            refresh();
          }}
        />
      )}
    </section>
  );
}
