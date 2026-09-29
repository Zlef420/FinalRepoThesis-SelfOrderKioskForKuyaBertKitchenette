import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import { useAuth } from "../context/AuthContext";
import { api, usePolling } from "../lib/api";

export default function LoginPage({ setup = false }) {
  const { user, login, refreshUser } = useAuth();
  const state = usePolling("/setup", 0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  if (user)
    return (
      <Navigate
        to={user.role === "admin" ? "/admin-page" : "/cashier-screen"}
        replace
      />
    );
  if (setup && state.data && !state.data.required)
    return <Navigate to="/login" replace />;
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (setup && password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const account = setup
        ? (await api("/setup", { method: "POST", body: { email, password } }))
            .user
        : await login(email, password);
      if (setup) await refreshUser();
      navigate(account.role === "admin" ? "/admin-page" : "/cashier-screen", {
        replace: true,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app-shell">
      <Header />
      <main className="page max-w-lg">
        <p className="eyebrow mt-8">KUYA BERT’S KITCHENETTE</p>
        <h1 className="page-title mb-3">
          {setup ? "Make it yours." : "Welcome back."}
        </h1>
        <p className="muted mb-7">
          {setup
            ? "Create the first administrator on the host computer at localhost. Your account stays on this computer."
            : "Sign in to manage orders and your menu."}
        </p>
        <form className="panel space-y-5" onSubmit={submit}>
          {(error || state.error) && (
            <div role="alert" className="error-box">
              {error || state.error.message}
            </div>
          )}
          <label className="block font-medium text-sm">
            Email address
            <input
              className="field mt-2"
              type="email"
              autoComplete="username"
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block font-medium text-sm">
            Password
            <input
              className="field mt-2"
              type="password"
              autoComplete={setup ? "new-password" : "current-password"}
              minLength={setup ? 10 : 1}
              maxLength={200}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {setup && (
            <>
              <p className="muted text-sm">
                Use at least 10 characters. There is no default password.
              </p>
              <label className="block font-medium text-sm">
                Confirm password
                <input
                  className="field mt-2"
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={200}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
            </>
          )}
          <button className="btn w-full" disabled={busy || state.loading}>
            {busy ? "Please wait…" : setup ? "Create administrator" : "Sign in"}
          </button>
        </form>
        {!setup && state.data?.required && (
          <Link className="back-link mt-5" to="/setup">
            First time? Set up this kiosk →
          </Link>
        )}
        {!setup && (
          <p className="text-sm muted mt-5">
            Forgot your password? Ask an administrator to reset it in Settings.
            For the only administrator, see the local recovery instructions in
            the README.
          </p>
        )}
        <Link to="/" className="back-link mt-6">
          ← Back to kiosk
        </Link>
      </main>
    </div>
  );
}
