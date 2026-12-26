import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../auth.js";
import { useI18n } from "../i18n.js";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";
import { Button } from "./ui.jsx";

// Sign-in is an email plus a 6-digit code. On localhost, with no mail server
// configured, the code is shown here. On the deployed site it is emailed.
export default function AccountBox({ bare = false }) {
  const { t } = useI18n();
  const { email, premium, canManage, playerLimit, deckLimit, requestCode, verify, logout, deleteAccount, openPortal } = useAuth();
  const { openPremium } = usePremiumSheet();
  const { premiumEnabled } = useFeatures();
  const [payError, setPayError] = useState("");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function send(event) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setDevCode("");
    try {
      const data = await requestCode(address.trim());
      setSent(true);
      if (data.devCode) setDevCode(data.devCode);
    } catch (err) {
      setError(t(err.code === "bad_email" ? "account.badEmail" : "account.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function login(event) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await verify(address.trim(), code.trim());
    } catch {
      setError(t("account.invalid"));
    } finally {
      setBusy(false);
    }
  }

  async function removeAccount() {
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
      setConfirmDelete(false);
    } catch {
      setError(t("account.deleteFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (email) {
    return (
      <div className={bare ? "flex flex-col gap-2 text-center" : "flex flex-col gap-2 rounded-2xl bg-surface px-3 py-3 text-center"}>
        <p className="w-full truncate text-center text-sm font-semibold leading-tight text-primary">
          {t("account.signedIn", { email })}
        </p>
        {premiumEnabled && premium && (
          <p className="text-center text-xs leading-snug text-muted">
            {t("premium.active", { players: playerLimit, decks: deckLimit })}
          </p>
        )}
        {premiumEnabled && premium && canManage && (
          <button
            type="button"
            onClick={async () => {
              setPayError("");
              try {
                const data = await openPortal();
                if (data.url) window.location.assign(data.url);
                else setPayError(t("premium.portalFailed"));
              } catch {
                setPayError(t("premium.portalFailed"));
              }
            }}
            className="min-h-11 w-full rounded-xl bg-surface px-3 py-2 text-sm font-bold text-primary ring-1 ring-border"
          >
            {t("premium.manage")}
          </button>
        )}
        {payError && (
          <p role="alert" className="text-xs text-[var(--color-danger)]">
            {payError}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <button type="button" onClick={logout} className="logout-plain">
            {t("account.logout")}
          </button>
          <button
            type="button"
            onClick={() => {
              setError("");
              setConfirmDelete(true);
            }}
            disabled={busy}
            className="delete-account-plain"
          >
            {t("account.deleteAccount")}
          </button>
        </div>
        {error && !confirmDelete && (
          <p role="alert" className="text-xs text-[var(--color-danger)]">
            {error}
          </p>
        )}
        {premiumEnabled && !premium && (
          <button
            type="button"
            onClick={openPremium}
            className="mt-1 min-h-11 w-full rounded-2xl bg-accent px-3 py-2 text-sm font-bold text-on-accent shadow-md ring-1 ring-border hover:bg-[var(--color-accent-hover)] disabled:opacity-60"
          >
            {t("premium.buy")}
          </button>
        )}
        {confirmDelete &&
          createPortal(
            <DeleteAccountConfirm
              busy={busy}
              error={error}
              onCancel={() => {
                if (busy) return;
                setConfirmDelete(false);
                setError("");
              }}
              onConfirm={removeAccount}
            />,
            document.body
          )}
      </div>
    );
  }

  return (
    <form
      onSubmit={sent ? login : send}
      className={bare ? "text-center" : "rounded-2xl bg-surface p-4 text-center"}
    >
      {!bare && <p className="text-base font-bold text-primary">{t("account.compact")}</p>}
      <p className={`mx-auto mb-3 max-w-xs text-sm leading-relaxed text-muted ${bare ? "" : "mt-1"}`}>
        {t("account.blurb")}
      </p>
      <input
        type="email"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        placeholder={t("account.email")}
        aria-label={t("account.email")}
        autoComplete="email"
        className="mb-2 w-full rounded-xl bg-surface px-3 py-3 text-center text-sm font-semibold text-primary outline-none ring-1 ring-border placeholder:text-center placeholder:text-faint"
      />
      {sent && (
        <input
          inputMode="numeric"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder={t("account.code")}
          aria-label={t("account.code")}
          autoComplete="one-time-code"
          className="mb-2 w-full rounded-xl bg-surface px-3 py-3 text-center text-sm font-semibold tracking-[0.3em] text-primary outline-none ring-1 ring-border placeholder:text-center placeholder:tracking-normal placeholder:text-faint"
        />
      )}
      <button
        type="submit"
        disabled={busy || !address.trim() || (sent && code.length !== 6)}
        className="min-h-11 w-full rounded-xl bg-surface py-2 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
      >
        {sent ? t("account.login") : t("account.send")}
      </button>
      {sent && !devCode && (
        <p role="status" className="mt-2 text-xs text-muted">
          {t("account.sent")}
        </p>
      )}
      {devCode && (
        <p role="status" className="mt-2 text-sm font-semibold text-primary">
          {t("account.devCode", { code: devCode })}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </form>
  );
}

function DeleteAccountConfirm({ busy, error, onCancel, onConfirm }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);

  useEffect(() => {
    dialogRef.current?.querySelector("button")?.focus();
    function onKey(e) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-overlay p-4 sm:items-center"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-body"
        className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-lg ring-1 ring-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-account-title" className="text-lg font-black text-primary">
          {t("account.deleteAccount")}
        </h2>
        <p id="delete-account-body" className="mt-2 text-sm leading-relaxed text-muted">
          {t("account.deleteConfirm")}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-[var(--color-danger)]">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t("deck.deleteCancel")}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy}>
            {t("account.deleteAccount")}
          </Button>
        </div>
      </div>
    </div>
  );
}
