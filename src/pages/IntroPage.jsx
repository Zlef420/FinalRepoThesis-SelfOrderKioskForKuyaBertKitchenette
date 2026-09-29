import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Utensils, ShoppingBag } from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { usePolling } from "../lib/api";
import { useCart } from "../context/CartContext";

export default function IntroPage() {
  const { data: ads } = usePolling("/ads", 15000);
  const setup = usePolling("/setup", 0);
  const [slide, setSlide] = useState(0);
  const { cartItems } = useCart();
  useEffect(() => {
    if (!ads?.length) return;
    const timer = setInterval(
      () => setSlide((value) => (value + 1) % ads.length),
      6000,
    );
    return () => clearInterval(timer);
  }, [ads?.length]);
  const ad = ads?.[slide % ads.length];
  return (
    <div className="app-shell">
      <Header />
      <main className="welcome-main">
        <div className="welcome-copy">
          <p className="eyebrow">WELCOME TO OUR TABLE</p>
          <h1>
            Your favorites.
            <br />
            <span>Freshly made.</span>
          </h1>
          <p className="welcome-description">
            A little comfort. A lot of flavor.
            <br />
            Your next good meal starts here.
          </p>
          <div className="flex flex-wrap gap-3 mt-7 text-sm text-stone-600">
            <span className="flex items-center gap-2">
              <Utensils size={17} /> Dine in
            </span>
            <span className="text-stone-300">/</span>
            <span className="flex items-center gap-2">
              <ShoppingBag size={17} /> Take out
            </span>
          </div>
          <Link to="/home" className="btn welcome-cta">
            {cartItems.length ? "Continue your order" : "Tap to order"}
            <ArrowRight size={22} />
          </Link>
          <p className="text-sm text-stone-500 mt-4">
            Order here. Pay cash at the counter.
          </p>
        </div>
        <div className="welcome-visual">
          <div className="visual-ring" />
          <img
            src={ad?.image || "/images/photos/kuyabertlogo.jpg"}
            alt={ad?.title || "Kuya Bert’s Kitchenette"}
            onError={(event) => {
              event.currentTarget.onerror = null;
              event.currentTarget.src = "/images/photos/kuyabertlogo.jpg";
            }}
          />
          <div className="welcome-stamp">
            Made for
            <br />
            <strong>good company.</strong>
          </div>
        </div>
        {setup.data?.required && (
          <div className="setup-notice">
            Welcome! Add your menu to get started.{" "}
            <Link to="/setup">Set up the local administrator →</Link>
          </div>
        )}
        {setup.error && (
          <div className="error-box mt-5" role="alert">
            {setup.error.message}
            <button className="underline ml-2" onClick={setup.refresh}>
              Retry connection
            </button>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
