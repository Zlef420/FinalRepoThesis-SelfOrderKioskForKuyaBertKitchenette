import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { errorMessage } from "./utils";

export default function StaffFrame({ title, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut(destination = "/login") {
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate(destination, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-orange-100 bg-white print:hidden">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-8">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-orange-700">
              Kuya Bert&apos;s Kitchenette
            </p>
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-stone-500 break-all">{user?.email}</span>
            <Link className="btn-secondary" to="/cashier-screen">
              Cashier
            </Link>
            {user?.role === "admin" && (
              <Link className="btn-secondary" to="/admin-page">
                Administration
              </Link>
            )}
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() => signOut("/")}
            >
              Kiosk · sign out
            </button>
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() => signOut()}
            >
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 sm:p-8">
        {error && (
          <p className="error-box mb-4" role="alert">
            {error}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
