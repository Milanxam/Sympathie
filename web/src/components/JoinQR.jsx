import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Share2 } from "lucide-react";
import { getCssColor } from "../theme.js";
import { useI18n } from "../i18n.js";

function shareText(t, code, url) {
  return t("qr.shareText", { code, url });
}

// JoinQR shows a small QR encoding the room's join URL. Tapping it opens a large
// version that's easy for others to scan across a table. Scanning opens the app
// with ?join=<code> pre-filled (see App.jsx).
// The enlarge overlay is portaled to document.body so lobby paper stacking
// (isolation: isolate) and the deck column cannot cover it.
export default function JoinQR({ url, code }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [fg, setFg] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const bannerRef = useRef(null);

  useEffect(() => {
    setFg(getCssColor("--color-text") || "#2b271b");
  }, []);

  useEffect(() => {
    let cancelled = false;
    bannerFile()
      .then((file) => {
        if (!cancelled) bannerRef.current = file;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Fully clear fill so the paper / sheet behind the QR shows through
  // (rgba is more reliable than the keyword "transparent" in SVG).
  const qrProps = {
    bgColor: "rgba(0,0,0,0)",
    fgColor: fg || "#2b271b",
    style: { background: "transparent" },
  };

  async function copyLink() {
    const text = shareText(t, code, url);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${text}\n${url}`);
      } else {
        const ta = document.createElement("textarea");
        ta.value = `${text}\n${url}`;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  async function bannerFile() {
    const res = await fetch("/og-banner.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return new File([blob], "sympathie.png", { type: blob.type || "image/png" });
  }

  async function shareInvite() {
    if (sharing) return;
    setSharing(true);
    const title = t("qr.shareTitle");
    const text = `${shareText(t, code, url)}\n${url}`;
    try {
      const file = bannerRef.current;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        return;
      }
      if (typeof navigator.share === "function") {
        await navigator.share({ title, text, url });
        return;
      }
      await copyLink();
    } catch (err) {
      if (err?.name === "AbortError") return;
      try {
        if (typeof navigator.share === "function") {
          await navigator.share({ title, text, url });
          return;
        }
      } catch (retryErr) {
        if (retryErr?.name === "AbortError") return;
      }
      await copyLink();
    } finally {
      setSharing(false);
    }
  }

  const overlay =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={t("qr.scan")}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-overlay p-6"
              >
                <p className="text-sm font-semibold uppercase tracking-widest text-on-dark">
                  {t("qr.scan")}
                </p>
                <div
                  className="rounded-3xl bg-surface p-5 ring-1 ring-border"
                  onClick={(e) => e.stopPropagation()}
                >
                  <QRCodeSVG value={url} size={240} level="M" {...qrProps} />
                </div>
                <p className="text-5xl font-black tracking-[0.3em] text-on-dark">
                  {code}
                </p>
                <p className="text-sm text-on-dark opacity-80">{t("qr.close")}</p>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  const shareBtn =
    "mx-auto mt-3 flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-surface-muted px-4 py-2 text-xs font-bold text-primary ring-1 ring-border transition active:scale-95 disabled:opacity-60";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("qr.enlarge")}
        className="relative z-10 mx-auto mt-4 flex flex-col items-center gap-2"
      >
        <span className="rounded-2xl p-2.5">
          <QRCodeSVG value={url} size={112} level="M" {...qrProps} />
        </span>
        <span className="text-xs font-semibold text-muted">
          {t("qr.scanHint")}
        </span>
      </button>

      <button
        type="button"
        onClick={shareInvite}
        disabled={sharing}
        aria-live="polite"
        className={shareBtn}
      >
        {linkCopied ? (
          <>
            <Check className="h-4 w-4 text-success" /> {t("qr.linkCopied")}
          </>
        ) : (
          <>
            <Share2 className="h-4 w-4" /> {t("qr.shareMore")}
          </>
        )}
      </button>
      {overlay}
    </>
  );
}
