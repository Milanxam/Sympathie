import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { useAuth } from "./auth.js";
import { useFeatures } from "./features.js";
import { useI18n } from "./i18n.js";

const PremiumContext = createContext(null);

export function PremiumProvider({ children }) {
  const { premiumEnabled } = useFeatures();
  const [open, setOpen] = useState(false);
  const openPremium = useCallback(() => {
    if (!premiumEnabled) return;
    setOpen(true);
  }, [premiumEnabled]);
  const closePremium = useCallback(() => setOpen(false), []);
  const value = useMemo(
    () => ({ open, openPremium, closePremium }),
    [open, openPremium, closePremium]
  );
  return (
    <PremiumContext.Provider value={value}>
      {children}
      {premiumEnabled && open && <PremiumSheet onClose={closePremium} />}
    </PremiumContext.Provider>
  );
}

export function usePremiumSheet() {
  const ctx = useContext(PremiumContext);
  if (!ctx) throw new Error("usePremiumSheet must be used within PremiumProvider");
  return ctx;
}

function PremiumSheet({ onClose }) {
  const { t } = useI18n();
  const { email, premium, canManage, requestCode, verify, startCheckout, applyPromo, openPortal, refresh } = useAuth();
  const [plan, setPlan] = useState("year");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(null);
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function promoMessage(err) {
    if (err?.code === "promo_used") return t("premium.promoUsed");
    if (err?.code === "promo_invalid") return t("premium.promoInvalid");
    return t("premium.checkoutFailed");
  }

  function formatEuro(cents, suffix) {
    const amount = (Number(cents) / 100).toFixed(2);
    return `€${amount} ${suffix}`;
  }

  const rows = [
    ["premium.rowPlayers", "8", "16"],
    ["premium.rowDecks", "4", "30"],
    ["premium.rowDeckSize", "100", "250"],
    ["premium.rowPremiumDecks", t("premium.no"), t("premium.yes")],
    ["premium.rowPins", "100", "200"],
  ];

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

  async function redeemPromo(event) {
    event?.preventDefault();
    const typed = promoCode.trim();
    if (!typed) return;
    setBusy(true);
    setError("");
    try {
      const data = await applyPromo(typed);
      if (data.premium) {
        await refresh();
        onClose();
        return;
      }
      if (data.kind === "percent") {
        setPromoApplied(data);
      } else {
        setError(t("premium.promoInvalid"));
      }
    } catch (err) {
      setPromoApplied(null);
      setError(promoMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function subscribe() {
    setBusy(true);
    setError("");
    try {
      const data = await startCheckout(plan, promoCode);
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      if (data.premium) {
        await refresh();
        onClose();
        return;
      }
      setError(t("premium.checkoutFailed"));
    } catch (err) {
      setError(err?.code === "promo_invalid" || err?.code === "promo_used" ? promoMessage(err) : t("premium.checkoutFailed"));
    }
    setBusy(false);
  }

  async function manage() {
    setBusy(true);
    setError("");
    try {
      const data = await openPortal();
      if (data.url) window.location.assign(data.url);
      else setError(t("premium.portalFailed"));
    } catch {
      setError(t("premium.portalFailed"));
    }
    setBusy(false);
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-overlay p-2 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="premium-sheet-title"
        className="flex max-h-[calc(100svh-0.75rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-surface shadow-lg ring-1 ring-border sm:max-h-[min(92svh,44rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-accent">{t("premium.badge")}</p>
            <h2 id="premium-sheet-title" className="text-xl font-black leading-tight text-primary sm:text-2xl">
              {t("premium.sheetTitle")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("light.close")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-primary ring-1 ring-border"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-5">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-muted p-1 ring-1 ring-border">
            <button
              type="button"
              aria-pressed={plan === "month"}
              onClick={() => setPlan("month")}
              className={`min-h-12 rounded-xl px-2 py-2 text-left ${
                plan === "month" ? "bg-accent text-on-accent" : "text-primary"
              }`}
            >
              <span className="block text-xs font-bold">{t("premium.monthly")}</span>
              <span className="block text-sm font-black">
                {promoApplied?.monthAmount
                  ? formatEuro(promoApplied.monthAmount, "/ month")
                  : t("premium.monthPrice")}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={plan === "year"}
              onClick={() => setPlan("year")}
              className={`min-h-12 rounded-xl px-2 py-2 text-left ${
                plan === "year" ? "bg-accent text-on-accent" : "text-primary"
              }`}
            >
              <span className="block text-xs font-bold">{t("premium.yearly")}</span>
              <span className="block text-sm font-black">
                {promoApplied?.yearAmount
                  ? formatEuro(promoApplied.yearAmount, "/ year")
                  : t("premium.yearPrice")}
              </span>
              <span className={`mt-0.5 block text-[11px] font-bold leading-tight ${plan === "year" ? "text-on-accent" : "text-muted"}`}>
                {t("premium.yearSave")}
              </span>
            </button>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-border">
            <div className="grid grid-cols-[1.15fr_0.55fr_1.2fr] bg-surface-muted px-3 py-2 text-xs font-black uppercase tracking-wide text-soft">
              <span>{t("premium.compare")}</span>
              <span className="text-center">{t("premium.freeCol")}</span>
              <span className="text-center">{t("premium.badge")}</span>
            </div>
            {rows.map(([key, free, paid]) => (
              <div
                key={key}
                className="grid grid-cols-[1.15fr_0.55fr_1.2fr] items-center border-t border-border px-3 py-2.5 text-sm"
              >
                <span className="pr-2 font-semibold leading-snug text-primary">{t(key)}</span>
                <span className="text-center text-muted">{free}</span>
                <span className="flex flex-col items-center justify-center text-center font-black leading-snug text-primary">
                  <span className="flex items-center justify-center gap-1">
                    <Check className="hidden h-3.5 w-3.5 shrink-0 text-success sm:block" />
                    {paid}
                  </span>
                  {key === "premium.rowPremiumDecks" && (
                    <span className="mt-0.5 text-[11px] font-semibold leading-tight text-soft">
                      {t("premium.yesFuture")}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>

          {!email && (
            <form onSubmit={sent ? login : send} className="mt-4 rounded-2xl bg-surface-muted p-3 ring-1 ring-border">
              <p className="text-sm font-black text-primary">{t("premium.createAccount")}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{t("premium.createHint")}</p>
              <input
                type="email"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t("account.email")}
                aria-label={t("account.email")}
                autoComplete="email"
                className="mt-3 w-full rounded-xl bg-surface px-3 py-3 text-base font-semibold text-primary outline-none ring-1 ring-border"
              />
              {sent && (
                <input
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  aria-label={t("account.code")}
                  autoComplete="one-time-code"
                  className="mt-2 w-full rounded-xl bg-surface px-3 py-3 text-center text-base font-semibold tracking-[0.3em] text-primary outline-none ring-1 ring-border placeholder:tracking-[0.3em] placeholder:text-faint"
                />
              )}
              <button
                type="submit"
                disabled={busy || !address.trim() || (sent && code.length !== 6)}
                className="mt-2 min-h-11 w-full rounded-xl bg-surface text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
              >
                {sent ? t("account.login") : t("premium.createAccount")}
              </button>
              {sent && !devCode && (
                <p role="status" className="mt-2 text-xs text-muted">{t("account.sent")}</p>
              )}
              {devCode && (
                <p role="status" className="mt-2 text-sm font-semibold text-primary">
                  {t("account.devCode", { code: devCode })}
                </p>
              )}
            </form>
          )}

          {email && !premium && (
            <form onSubmit={redeemPromo} className="mt-4 rounded-2xl bg-surface-muted p-3 ring-1 ring-border">
              <label htmlFor="premium-promo-code" className="text-sm font-black text-primary">
                {t("premium.promoLabel")}
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="premium-promo-code"
                  type="text"
                  value={promoCode}
                  onChange={(e) => {
                    setPromoCode(e.target.value);
                    setPromoApplied(null);
                  }}
                  placeholder={t("premium.promoPlaceholder")}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck="false"
                  className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-3 text-base font-semibold text-primary outline-none ring-1 ring-border"
                />
                <button
                  type="submit"
                  disabled={busy || !promoCode.trim()}
                  className="shrink-0 rounded-xl bg-surface px-3 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
                >
                  {t("premium.promoApply")}
                </button>
              </div>
              {promoApplied?.kind === "percent" && (
                <p role="status" className="mt-2 text-xs font-semibold text-primary">
                  {t("premium.promoApplied", { percent: promoApplied.percent })}
                </p>
              )}
            </form>
          )}
          {email && !premium && (
            <button
              type="button"
              disabled={busy}
              onClick={subscribe}
              className="mt-4 min-h-12 w-full rounded-2xl bg-accent px-3 text-sm font-black text-on-accent ring-1 ring-border disabled:opacity-60"
            >
              {plan === "year" ? t("premium.subscribeYear") : t("premium.subscribeMonth")}
            </button>
          )}
          {premium && canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={manage}
              className="mt-4 min-h-12 w-full rounded-2xl bg-accent px-3 text-sm font-black text-on-accent ring-1 ring-border disabled:opacity-60"
            >
              {t("premium.manage")}
            </button>
          )}
          {premium && !canManage && (
            <p role="status" className="mt-4 text-center text-sm font-semibold text-primary">
              {t("premium.lifetimeOn")}
            </p>
          )}
          {email && (
            <p className="mt-2 text-center text-xs text-muted">{t("account.signedIn", { email })}</p>
          )}
          {/* Keep this slot filled so an error cannot grow the bottom-aligned sheet. */}
          <div className="mt-2 min-h-10" aria-live="polite">
            <p
              role={error ? "alert" : undefined}
              className="text-center text-sm font-semibold leading-5 text-[var(--color-danger)]"
            >
              {error || "\u00a0"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
