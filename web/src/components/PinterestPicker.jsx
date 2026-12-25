import { useState } from "react";
import { CheckCheck, Plus, Search, X } from "lucide-react";
import { SafeImage, Spinner } from "./ui.jsx";
import PinCountSlider, { PIN_COUNT_DEFAULT, PIN_COUNT_FREE } from "./PinCountSlider.jsx";
import { useI18n } from "../i18n.js";
import { searchImages } from "../net.js";
import { useAuth } from "../auth.js";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";

const ERROR_KEYS = {
  pinterest_auth: "pin.auth",
  pinterest_not_configured: "pin.missing",
  pinterest_failed: "pin.failed",
  search_failed: "pin.failed",
  rate_limited: "pin.limited",
  missing_query: "pin.empty",
};

// Keyword search against the server's Pinterest token. Selected images are
// handed back so the deck editor can copy them into /uploads.
export default function PinterestPicker({ onAdd, onSave, disabled, addLabel, embedded }) {
  const { t } = useI18n();
  const { premium } = useAuth();
  const { premiumEnabled } = useFeatures();
  const { openPremium } = usePremiumSheet();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState({});
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [searched, setSearched] = useState(false);
  const [count, setCount] = useState(PIN_COUNT_DEFAULT);

  const selected = items.filter((item) => picked[item.id]);
  const needsPremium = premiumEnabled && !premium && count > PIN_COUNT_FREE;

  async function search(event) {
    event?.preventDefault();
    const q = query.trim();
    if (loading || disabled) return;
    if (needsPremium) {
      openPremium();
      return;
    }
    if (!q) return;
    setLoading(true);
    setError("");
    setPicked({});
    try {
      const data = await searchImages(q, count);
      setItems(Array.isArray(data.items) ? data.items : []);
      setSource(data.source || "");
      setSearched(true);
    } catch (err) {
      setItems([]);
      setSource("");
      setSearched(true);
      setError(t(ERROR_KEYS[err.code] || "pin.failed"));
    } finally {
      setLoading(false);
    }
  }

  function toggle(id) {
    setPicked((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const allPicked = items.length > 0 && selected.length === items.length;

  function clearAll() {
    setPicked({});
  }

  function selectAll() {
    const next = {};
    for (const item of items) next[item.id] = true;
    setPicked(next);
  }

  async function saveSelected() {
    if (!selected.length || !onSave || disabled || adding) return;
    setAdding(true);
    setError("");
    try {
      await onSave(selected, query.trim());
      setPicked({});
    } catch {
      setError(t("pin.failed"));
    } finally {
      setAdding(false);
    }
  }

  async function useSelected() {
    if (!selected.length || disabled || adding) return;
    setAdding(true);
    setError("");
    try {
      await onAdd(selected, query.trim());
      setPicked({});
    } catch {
      setError(t("pin.failed"));
    } finally {
      setAdding(false);
    }
  }

  return (
    <form onSubmit={search} className={embedded ? "" : "rounded-xl bg-surface-muted p-3 ring-1 ring-border"}>
      {!embedded && <p className="mb-2 text-sm font-bold text-primary">{t("pin.searchTitle")}</p>}
      <label className="mb-2 block text-xs font-semibold text-soft">
        {t("pin.keyword")}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={80}
          placeholder={t("pin.placeholder")}
          className="mt-1 w-full rounded-xl bg-surface px-3 py-2 text-base font-normal text-soft outline-none ring-1 ring-border placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)]"
        />
      </label>
      <PinCountSlider value={count} onChange={setCount} disabled={disabled || loading || adding} />
      <button
        type="submit"
        disabled={disabled || loading || adding || (!needsPremium && !query.trim())}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-center text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
      >
        {loading ? <Spinner /> : needsPremium ? null : <Search className="h-4 w-4" />}
        {loading ? t("pin.searching") : needsPremium ? t("pin.needPremium") : t("pin.search")}
      </button>

      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          {error}
        </p>
      )}
      {source === "account" && items.length > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-muted">{t("pin.account")}</p>
      )}
      {source === "pinterest" && items.length > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("pin.count", { count: items.length })}
        </p>
      )}
      {items.length > 0 && (
        <div className="sticky top-2 z-10 mt-3 flex flex-col gap-2 rounded-2xl bg-surface p-2 shadow-md ring-1 ring-border">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={allPicked ? clearAll : selectAll}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-surface-muted px-3 text-sm font-black text-primary ring-2 ring-[var(--color-accent)] active:scale-[0.98]"
            >
              {allPicked ? <X className="h-4 w-4" /> : <CheckCheck className="h-4 w-4" />}
              {allPicked ? t("pin.clearAll") : t("pin.selectAll", { count: items.length })}
            </button>
            <span className="shrink-0 px-1 text-xs font-bold text-soft">
              {t("pin.selected", { count: selected.length })}
            </span>
          </div>
          <button
            type="button"
            disabled={disabled || adding || selected.length === 0}
            onClick={useSelected}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 text-sm font-black text-on-accent shadow-sm ring-1 ring-border disabled:opacity-50"
          >
            {adding ? <Spinner /> : <Plus className="h-4 w-4" />}
            {`${addLabel || t("pin.create")}${selected.length ? ` (${selected.length})` : ""}`}
          </button>
        </div>
      )}
      {searched && !error && items.length === 0 && !loading && (
        <p className="mt-2 text-sm text-muted">{t("pin.empty")}</p>
      )}

      {items.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {items.map((item) => {
            const on = !!picked[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggle(item.id);
                }}
                aria-pressed={on}
                aria-label={item.title || t("pin.title")}
                className={`relative aspect-square touch-manipulation overflow-hidden rounded-xl ring-2 transition ${
                  on ? "ring-[var(--color-accent-text)] ring-offset-2 ring-offset-[var(--color-bg)]" : "ring-border"
                }`}
              >
                <SafeImage
                  src={item.image}
                  alt={item.title || ""}
                  className="h-full w-full"
                  imgClassName="h-full w-full object-cover"
                />
                <span
                  className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-black shadow ${
                    on ? "bg-accent text-on-accent" : "bg-surface/90 text-soft ring-1 ring-border"
                  }`}
                >
                  {on ? "✓" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selected.length > 0 && (
        <button
          type="button"
          disabled={disabled || adding}
          onClick={useSelected}
          className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-accent py-2.5 text-sm font-bold text-on-accent disabled:opacity-50"
        >
          {`${addLabel || t("pin.create")} (${selected.length})`}
        </button>
      )}
      {selected.length > 0 && onSave && (
        <button
          type="button"
          disabled={disabled || adding}
          onClick={saveSelected}
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl bg-surface py-2.5 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
        >
          {t("account.saveSelected", { count: selected.length })}
        </button>
      )}
    </form>
  );
}
