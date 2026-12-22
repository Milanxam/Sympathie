import { useState } from "react";
import { Link2 } from "lucide-react";
import PinCountSlider, { PIN_COUNT_DEFAULT, PIN_COUNT_FREE } from "./PinCountSlider.jsx";
import { useI18n } from "../i18n.js";
import { useAuth } from "../auth.js";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";

const ERRORS = {
  bad_board: "pin.boardBad",
  board_empty: "pin.boardEmpty",
  pinterest_failed: "pin.failed",
  rate_limited: "pin.limited",
};

// Separate from keyword search: paste a public board link (full URL or pin.it
// from the mobile share sheet) and make a deck from that board's pictures.
export default function PinterestBoard({ onCreate, disabled, embedded }) {
  const { t } = useI18n();
  const { premium } = useAuth();
  const { premiumEnabled } = useFeatures();
  const { openPremium } = usePremiumSheet();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(PIN_COUNT_DEFAULT);
  const needsPremium = premiumEnabled && !premium && count > PIN_COUNT_FREE;

  async function submit(event) {
    event?.preventDefault();
    const url = link.trim();
    if (busy || disabled) return;
    if (needsPremium) {
      openPremium();
      return;
    }
    if (!url) return;
    setBusy(true);
    setError("");
    try {
      await onCreate(url, count);
      setLink("");
    } catch (err) {
      setError(t(ERRORS[err.code] || "pin.boardEmpty"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={embedded ? "" : "rounded-xl bg-surface-muted p-3 ring-1 ring-border"}>
      {!embedded && <p className="mb-2 text-sm font-bold text-primary">{t("pin.boardTitle")}</p>}
      <p className="mb-2 text-xs leading-relaxed text-muted">{t("pin.boardHint")}</p>
      <input
        aria-label={t("pin.boardTitle")}
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder={t("pin.boardPlaceholder")}
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className="mb-2 w-full rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-primary outline-none ring-1 ring-border focus:ring-2 focus:ring-[var(--color-accent)]"
      />
      <PinCountSlider value={count} onChange={setCount} disabled={disabled || busy} />
      <button
        type="submit"
        disabled={disabled || busy || (!needsPremium && !link.trim())}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-center text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
      >
        {needsPremium ? null : <Link2 className="h-4 w-4" />}
        {busy ? t("pin.boardWorking") : needsPremium ? t("pin.needPremium") : t("pin.boardAdd")}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </form>
  );
}
