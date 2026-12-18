import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { AnimatePresence, motion } from "framer-motion";
import { getCssColor } from "../theme.js";
import { useI18n } from "../i18n.js";

// JoinQR shows a small QR encoding the room's join URL. Tapping it opens a large
// version that's easy for others to scan across a table. Scanning opens the app
// with ?join=<code> pre-filled (see App.jsx).
// The enlarge overlay is portaled to document.body so lobby paper stacking
// (isolation: isolate) and the deck column cannot cover it.
export default function JoinQR({ url, code }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [fg, setFg] = useState("");

  useEffect(() => {
    setFg(getCssColor("--color-text") || "#2b271b");
  }, []);

  // Fully clear fill so the paper / sheet behind the QR shows through
  // (rgba is more reliable than the keyword "transparent" in SVG).
  const qrProps = {
    bgColor: "rgba(0,0,0,0)",
    fgColor: fg || "#2b271b",
    style: { background: "transparent" },
  };

  const overlay =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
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

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative z-10 mx-auto mt-4 flex flex-col items-center gap-2"
      >
        <span className="rounded-2xl p-2.5">
          <QRCodeSVG value={url} size={112} level="M" {...qrProps} />
        </span>
        <span className="text-xs font-semibold text-muted">
          {t("qr.scanHint")}
        </span>
      </button>
      {overlay}
    </>
  );
}
