import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Plus, Minus, ArrowRight, ShoppingBag, Search } from "lucide-react";
import Header from "../components/Header";
import { money, usePolling } from "../lib/api";
import { useCart } from "../context/CartContext";
import { readSession } from "../lib/storage";

export default function Home() {
  const {
    data: products,
    error,
    loading,
    refresh,
  } = usePolling("/products", 10000);
  const {
    cartItems,
    addToCart,
    setQuantity,
    diningOption,
    setDiningOption,
    total,
  } = useCart();
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  if (readSession("kiosk-pending-order", null))
    return <Navigate to="/review-order" replace />;
  const categories = [
    "All",
    ...new Set(
      (products || []).map((product) => product.category).filter(Boolean),
    ),
  ];
  const visible = (products || []).filter(
    (product) =>
      (category === "All" || category === product.category) &&
      (product.name + " " + product.description)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const count = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div className="app-shell">
      <Header />
      <main className="menu-layout">
        <section className="min-w-0">
          <p className="eyebrow">SOMETHING FOR EVERY CRAVING</p>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <h1 className="page-title">What sounds good?</h1>
            <label className="search-field">
              <Search size={18} />
              <input
                aria-label="Search menu"
                placeholder="Find a favorite…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          <div className="category-tabs" aria-label="Menu categories">
            {categories.map((name) => (
              <button
                key={name}
                className={category === name ? "active" : ""}
                onClick={() => setCategory(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {error && (
            <div className="error-box mb-5" role="alert">
              {error.message}
              <button className="underline ml-2" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          {loading && <p className="muted py-12">Getting the menu ready…</p>}
          {!loading && !error && !products?.length && (
            <div className="empty-state">
              <ShoppingBag size={36} />
              <h2>The menu is getting ready.</h2>
              <p>Please ask a staff member to add today’s dishes.</p>
            </div>
          )}
          {!loading && !!products?.length && !visible.length && (
            <p className="muted py-12">No dishes match your search.</p>
          )}
          <div className="menu-grid">
            {visible.map((product) => (
              <article
                key={product.id}
                className={
                  "food-card " + (!product.available ? "unavailable" : "")
                }
              >
                <div className="food-image">
                  <img
                    src={product.image || "/images/placeholder.svg"}
                    alt={product.name}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = "/images/placeholder.svg";
                    }}
                  />
                  {!product.available && (
                    <span className="sold-out">Sold out</span>
                  )}
                </div>
                <div className="food-info">
                  <span className="food-category">{product.category}</span>
                  <h2>{product.name}</h2>
                  <p>
                    {product.description || "Freshly prepared, just for you."}
                  </p>
                  <div className="flex justify-between items-center mt-5">
                    <strong>{money(product.price)}</strong>
                    <button
                      className="add-button"
                      aria-label={"Add " + product.name}
                      disabled={!product.available || !!error}
                      onClick={() => addToCart(product)}
                    >
                      <Plus size={19} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
        <aside className="cart-panel">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-bold">Your order</h2>
            <span className="count-badge">{count}</span>
          </div>
          <div className="dining-toggle">
            {["Dine In", "Take Out"].map((option) => (
              <button
                key={option}
                className={diningOption === option ? "active" : ""}
                onClick={() => setDiningOption(option)}
              >
                {option}
              </button>
            ))}
          </div>
          {!cartItems.length ? (
            <div className="empty-cart">
              <ShoppingBag size={38} />
              <p>
                A good meal starts
                <br />
                with your first pick.
              </p>
            </div>
          ) : (
            <div className="cart-items">
              {cartItems.map((item) => (
                <div className="cart-item" key={item.id}>
                  <div className="flex justify-between gap-2">
                    <strong>{item.name}</strong>
                    <span>{money(item.price * item.quantity)}</span>
                  </div>
                  <div className="quantity-control mt-3">
                    <button
                      aria-label={"Remove one " + item.name}
                      onClick={() => setQuantity(item.id, item.quantity - 1)}
                    >
                      <Minus size={14} />
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      aria-label={"Add one " + item.name}
                      disabled={item.quantity >= 99}
                      onClick={() => setQuantity(item.id, item.quantity + 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="cart-total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          <Link
            to="/review-order"
            className={
              "btn w-full " + (!cartItems.length ? "disabled-link" : "")
            }
            aria-disabled={!cartItems.length}
            onClick={(e) => {
              if (!cartItems.length) e.preventDefault();
            }}
          >
            Review order
            <ArrowRight size={18} />
          </Link>
          <p className="text-xs text-center text-stone-500 mt-3">
            Cash payment at the counter
          </p>
        </aside>
      </main>
      {count > 0 && (
        <div className="mobile-cart-bar no-print">
          <span>
            {count} {count === 1 ? "item" : "items"} ·{" "}
            <strong>{money(total)}</strong>
          </span>
          <Link to="/review-order" className="btn">
            Review <ArrowRight size={17} />
          </Link>
        </div>
      )}
    </div>
  );
}
