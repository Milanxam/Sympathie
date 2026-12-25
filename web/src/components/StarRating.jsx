import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Star } from "lucide-react";
import { Button } from "./ui.jsx";
import { httpBase } from "../net.js";
import { useI18n } from "../i18n.js";

const NOTE_LIMIT = 50;

export default function StarRating({ source = "footer", onClose }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    dialogRef.current?.querySelector("button")?.focus();
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    if (stars < 1 || stars > 5 || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${httpBase()}/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stars,
          note: note.trim().slice(0, NOTE_LIMIT),
          source,
        }),
      });
      if (!res.ok) throw new Error("rating");
      setDone(true);
    } catch {
      setError(t("rating.failed"));
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-overlay p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="star-rating-title"
        className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-lg ring-1 ring-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="star-rating-title" className="text-lg font-black text-primary">
          {done ? t("rating.thanks") : t("rating.title")}
        </h2>
        {done ? (
          <div className="mt-5">
            <Button onClick={onClose}>{t("rating.close")}</Button>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t("rating.body")}</p>
            <div className="mt-4 flex items-center justify-center gap-1" role="radiogroup" aria-label={t("rating.stars")}>
              {[1, 2, 3, 4, 5].map((value) => {
                const on = value <= stars;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={stars === value}
                    aria-label={t("rating.starN", { n: value })}
                    onClick={() => setStars(value)}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-[#d4a017]"
                  >
                    <Star
                      className="h-7 w-7"
                      strokeWidth={1.8}
                      fill={on ? "currentColor" : "none"}
                    />
                  </button>
                );
              })}
            </div>
            <label className="mt-3 block" htmlFor="star-rating-note">
              <span className="sr-only">{t("rating.note")}</span>
              <input
                id="star-rating-note"
                value={note}
                maxLength={NOTE_LIMIT}
                onChange={(e) => setNote(e.target.value.slice(0, NOTE_LIMIT))}
                placeholder={t("rating.notePlaceholder")}
                className="w-full rounded-2xl bg-surface-muted px-3 py-2.5 text-sm font-medium text-primary outline-none ring-1 ring-border placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)]"
              />
            </label>
            {error && (
              <p role="alert" className="mt-2 text-center text-sm font-semibold text-[var(--color-danger)]">
                {error}
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <Button onClick={submit} disabled={stars < 1 || busy}>
                {t("rating.send")}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                {t("rating.skip")}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
