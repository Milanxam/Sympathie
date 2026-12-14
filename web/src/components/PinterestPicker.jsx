import { useState } from "react";
import { Search } from "lucide-react";
import { Spinner } from "./ui.jsx";
import { useI18n } from "../i18n.js";
import { searchImages } from "../net.js";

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
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState({});
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [searched, setSearched] = useState(false);

  const selected = items.filter((item) => picked[item.id]);

  async function search(event) {
    event?.preventDefault();
    const q = query.trim();
    if (!q || loading || disabled) return;
    setLoading(true);
    setError("");
    setPicked({});
    try {
      const data = await searchImages(q);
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
      <button
        type="submit"
        disabled={disabled || loading || adding || !query.trim()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface py-2.5 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-50"
      >
        {loading ? <Spinner /> : <Search className="h-4 w-4" />}
        {loading ? t("pin.searching") : t("pin.search")}
      </button>

      {error && <p className="mt-2 text-sm text-[var(--color-danger)]">{error}</p>}
      {source === "account" && items.length > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-muted">{t("pin.account")}</p>
      )}
      {source === "pinterest" && items.length > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("pin.count", { count: items.length })}
        </p>
      )}
      {items.length > 0 && (
        <button
          type="button"
          onClick={selectAll}
          className="mt-2 text-sm font-bold text-soft underline"
        >
          {t("pin.selectAll", { count: items.length })}
        </button>
      )}
      {searched && !error && items.length === 0 && !loading && (
        <p className="mt-2 text-sm text-muted">{t("pin.empty")}</p>
      )}

      {items.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {items.map((item) => {
            const on = !!picked[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggle(item.id)}
                aria-pressed={on}
                className={`relative aspect-square overflow-hidden rounded-xl ring-2 ${
                  on ? "ring-[var(--color-accent)]" : "ring-transparent"
                }`}
              >
                <img
                  src={item.image}
                  alt={item.title || ""}
                  className="h-full w-full object-cover"
                />
                {on && (
                  <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-xs font-black text-on-accent">
                    ✓
                  </span>
                )}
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
