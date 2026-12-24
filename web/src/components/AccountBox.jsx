import { useState } from "react";
import { useAuth } from "../auth.js";
import { useI18n } from "../i18n.js";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";

// Sign-in is an email plus a 6-digit code. On localhost, with no mail server
// configured, the code is shown here. On the deployed site it is emailed.
export default function AccountBox({ quiet = false, bare = false }) {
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
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
    } catch {
      setError(t("account.deleteFailed"));
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  if (email) {
    return (
      <div
        className={
          quiet
            ? "flex flex-col gap-2 rounded-2xl bg-surface-muted px-4 py-3 text-left"
            : "rounded-2xl bg-surface p-4 text-center"
        }
      >
        <div className={quiet ? "flex items-center gap-2" : ""}>
          <p className={`text-sm font-semibold text-primary ${quiet ? "min-w-0 flex-1 truncate" : ""}`}>
            {t("account.signedIn", { email })}
          </p>
          <span
            role="button"
            tabIndex={0}
            onClick={logout}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                logout();
              }
            }}
            className={`logout-plain ${quiet ? "shrink-0" : "mt-2"}`}
          >
            {t("account.logout")}
          </span>
        </div>
        <p className="text-left text-xs leading-relaxed text-muted">
          {premiumEnabled && premium
            ? t("premium.active", { players: playerLimit, decks: deckLimit })
            : t("premium.free", { players: playerLimit, decks: deckLimit })}
        </p>
        {premiumEnabled && !premium && (
          <button
            type="button"
            onClick={openPremium}
            className="min-h-11 w-full rounded-xl bg-surface py-2 text-sm font-bold text-primary ring-1 ring-border"
          >
            {t("premium.buy")}
          </button>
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
            className="min-h-11 w-full rounded-xl bg-surface py-2 text-sm font-bold text-primary ring-1 ring-border"
          >
            {t("premium.manage")}
          </button>
        )}
        {payError && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {payError}
          </p>
        )}
        <button
          type="button"
          onClick={removeAccount}
          disabled={busy}
          className="text-left text-xs font-bold text-[var(--color-danger)] disabled:opacity-50"
        >
          {confirmDelete ? t("account.deleteConfirm") : t("account.deleteAccount")}
        </button>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </div>
    );
  }

  if (quiet) {
    return (
      <form onSubmit={sent ? login : send} className="text-left">
        <p className="mb-1.5 text-base font-semibold text-primary short:mb-1">{t("account.homeLabel")}</p>
        {sent && !devCode && (
          <p role="status" className="mb-2 text-xs leading-relaxed text-muted">{t("account.sent")}</p>
        )}
        {devCode && (
          <p role="status" className="mb-2 text-sm font-semibold text-primary">
            {t("account.devCode", { code: devCode })}
          </p>
        )}
        <div className="flex items-center overflow-hidden rounded-2xl bg-surface-muted ring-1 ring-border">
          {sent ? (
            <input
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={t("account.code")}
              aria-label={t("account.code")}
              autoComplete="one-time-code"
              className="min-w-0 flex-1 bg-transparent px-4 py-3 text-left text-base font-medium tracking-[0.2em] text-primary outline-none placeholder:text-left placeholder:font-normal placeholder:tracking-normal placeholder:text-faint"
            />
          ) : (
            <input
              type="email"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t("account.email")}
              aria-label={t("account.email")}
              autoComplete="email"
              className="min-w-0 flex-1 bg-transparent px-4 py-3 text-left text-base font-medium text-primary outline-none placeholder:text-left placeholder:font-normal placeholder:text-faint"
            />
          )}
          <button
            type="submit"
            disabled={busy || !address.trim() || (sent && code.length !== 6)}
            className="shrink-0 px-4 py-4 text-sm font-bold text-soft disabled:opacity-40"
          >
            {sent ? t("account.login") : t("account.send")}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </form>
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
