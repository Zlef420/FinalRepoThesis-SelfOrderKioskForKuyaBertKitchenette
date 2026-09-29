import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, uploadImage, usePolling } from "../lib/api";
import Modal from "./staff/Modal";
import { businessDate, errorMessage } from "./staff/utils";

function AccountEditor({ account, onClose, onSaved }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("cashier");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api(account ? `/accounts/${account.id}` : "/accounts", {
        method: account ? "PATCH" : "POST",
        body: account ? { password } : { email: email.trim(), password, role },
      });
      await onSaved(account);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={account ? "Reset password" : "Create staff account"}
      onClose={onClose}
      busy={busy}
    >
      <form className="space-y-4" onSubmit={submit}>
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
        {account ? (
          <p className="text-stone-600 break-all">
            Set a new password for <strong>{account.email}</strong>. This signs
            the account out on all devices.
          </p>
        ) : (
          <>
            <label className="block font-medium">
              Email
              <input
                className="field mt-1 w-full"
                type="email"
                autoComplete="off"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
              />
            </label>
            <label className="block font-medium">
              Access
              <select
                className="field mt-1 w-full"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                disabled={busy}
              >
                <option value="cashier">Cashier</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
          </>
        )}
        <label className="block font-medium">
          {account ? "New password" : "Password"}
          <input
            className="field mt-1 w-full"
            type="password"
            autoComplete="new-password"
            minLength={10}
            maxLength={200}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
          />
        </label>
        <p className="text-sm text-stone-500">
          Use at least 10 characters. Each staff member should have their own
          account.
        </p>
        <label className="block font-medium">
          Confirm password
          <input
            className="field mt-1 w-full"
            type="password"
            autoComplete="new-password"
            minLength={10}
            maxLength={200}
            required
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            disabled={busy}
          />
        </label>
        <button className="btn w-full" type="submit" disabled={busy}>
          {busy ? "Saving…" : account ? "Save new password" : "Create account"}
        </button>
      </form>
    </Modal>
  );
}

function AdEditor({ onClose, onSaved }) {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!file) {
      setError("Choose an image for this promotion.");
      return;
    }
    setBusy(true);
    try {
      const image = await uploadImage(file);
      await api("/ads", {
        method: "POST",
        body: { title: title.trim(), image },
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Add promotion" onClose={onClose} busy={busy}>
      <form className="space-y-4" onSubmit={submit}>
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
        <label className="block font-medium">
          Title
          <input
            className="field mt-1 w-full"
            required
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={busy}
          />
        </label>
        <label className="block font-medium">
          Promotion image
          <input
            className="field mt-1 w-full"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            disabled={busy}
          />
        </label>
        <p className="text-sm text-stone-500">
          JPEG, PNG or WebP, up to 5 MB. A wide landscape image fits best.
        </p>
        <button type="submit" className="btn w-full" disabled={busy}>
          {busy ? "Uploading…" : "Save promotion"}
        </button>
      </form>
    </Modal>
  );
}

export default function Settings() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const accounts = usePolling("/accounts", 10000);
  const ads = usePolling("/ads", 10000);
  const [accountEditor, setAccountEditor] = useState(null);
  const [adEditor, setAdEditor] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function remove(path, label, refresh) {
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    setBusy(path);
    setError("");
    setMessage("");
    try {
      await api(path, { method: "DELETE", body: {} });
      setMessage(`${label} deleted.`);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  async function backup() {
    setBusy("backup");
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/backup", {
        credentials: "same-origin",
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(
          detail.error || "Could not download the database backup.",
        );
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `kuyabert-backup-${businessDate()}.sqlite`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        "Database backup downloaded. Also copy data/uploads from the server to back up uploaded photos.",
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  async function accountSaved(account) {
    setAccountEditor(null);
    if (account?.id === user.id) {
      await refreshUser();
      navigate("/login", { replace: true });
      return;
    }
    setMessage(
      account
        ? "Password reset. The account must sign in again."
        : "Staff account created.",
    );
    accounts.refresh();
  }
  return (
    <div className="space-y-6">
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-green-50 p-4 text-green-800">
          {message}
        </p>
      )}
      <section className="panel">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Staff accounts</h2>
            <p className="muted">
              Cashiers handle orders. Administrators also manage the menu and
              accounts.
            </p>
          </div>
          <button
            className="btn"
            onClick={() => {
              setAccountEditor({ account: null });
              setMessage("");
            }}
          >
            + Create account
          </button>
        </div>
        {accounts.error && (
          <p className="error-box mb-4" role="alert">
            {errorMessage(accounts.error)}
          </p>
        )}
        {accounts.loading && !accounts.data && (
          <p className="muted">Loading accounts…</p>
        )}
        <div className="divide-y">
          {(accounts.data || []).map((account) => (
            <div
              key={account.id}
              className="flex flex-wrap items-center justify-between gap-4 py-4"
            >
              <div className="min-w-0">
                <p className="break-all font-semibold">
                  {account.email}
                  {account.id === user.id && " (you)"}
                </p>
                <p className="text-sm capitalize text-stone-500">
                  {account.role}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-secondary"
                  disabled={Boolean(busy) || Boolean(accounts.error)}
                  onClick={() => setAccountEditor({ account })}
                >
                  Reset password
                </button>
                <button
                  className="btn-danger"
                  disabled={
                    Boolean(busy) ||
                    account.id === user.id ||
                    Boolean(accounts.error)
                  }
                  onClick={() =>
                    remove(
                      `/accounts/${account.id}`,
                      `account ${account.email}`,
                      accounts.refresh,
                    )
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          className="mt-3 text-sm font-semibold text-orange-700 underline"
          onClick={accounts.refresh}
        >
          Refresh accounts
        </button>
      </section>
      <section className="panel">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Kiosk promotions</h2>
            <p className="muted">
              Photos stored locally and shown on the welcome screen.
            </p>
          </div>
          <button
            className="btn"
            onClick={() => {
              setAdEditor(true);
              setMessage("");
            }}
          >
            + Add promotion
          </button>
        </div>
        {ads.error && (
          <p className="error-box mb-4" role="alert">
            {errorMessage(ads.error)}
          </p>
        )}
        {ads.loading && !ads.data && (
          <p className="muted">Loading promotions…</p>
        )}
        {!ads.loading && !ads.error && !ads.data?.length && (
          <p className="muted">No promotions yet.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(ads.data || []).map((ad) => (
            <article
              key={ad.id}
              className="overflow-hidden rounded-xl border border-stone-200"
            >
              <img
                src={ad.image}
                alt={ad.title}
                className="aspect-video w-full object-cover"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 p-3">
                <h3 className="font-semibold break-words">{ad.title}</h3>
                <button
                  className="btn-danger"
                  disabled={Boolean(busy) || Boolean(ads.error)}
                  onClick={() =>
                    remove(
                      `/ads/${ad.id}`,
                      `promotion ${ad.title}`,
                      ads.refresh,
                    )
                  }
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="panel border border-orange-200">
        <h2 className="text-xl font-bold">Back up restaurant data</h2>
        <p className="mt-2 max-w-3xl text-stone-600">
          Download a consistent copy of your local database, including menu,
          orders and accounts. Keep it somewhere safe, such as an external
          drive. Backups contain private account information.
        </p>
        <p className="mt-2 max-w-3xl text-stone-600">
          Uploaded images are separate: also copy the <code>data/uploads</code>{" "}
          folder from the server computer. The database download alone does not
          include these photos.
        </p>
        <button className="btn mt-4" disabled={Boolean(busy)} onClick={backup}>
          {busy === "backup" ? "Preparing backup…" : "Download database backup"}
        </button>
      </section>
      {accountEditor && (
        <AccountEditor
          account={accountEditor.account}
          onClose={() => setAccountEditor(null)}
          onSaved={accountSaved}
        />
      )}
      {adEditor && (
        <AdEditor
          onClose={() => setAdEditor(false)}
          onSaved={() => {
            setAdEditor(false);
            setMessage("Promotion saved.");
            ads.refresh();
          }}
        />
      )}
    </div>
  );
}
