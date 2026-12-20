import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Image as ImageIcon, X } from "lucide-react";
import { resolveSrc } from "../net.js";
import { useI18n } from "../i18n.js";
import { assignTones, playerToneOrder, swatchFor, swatchInk } from "../theme.js";

/** Card / deck photo that never shows the browser's broken-image icon. */
export function SafeImage({
  src,
  alt = "",
  className = "",
  imgClassName = "h-full w-full object-cover",
  style,
  onLoad,
  onError,
  draggable = false,
  ...rest
}) {
  const [status, setStatus] = useState("loading");
  const imgRef = useRef(null);

  // Reset when src changes, and pick up cache hits (onLoad may not fire again).
  useEffect(() => {
    setStatus("loading");
    const img = imgRef.current;
    if (!src) return undefined;
    if (img?.complete) {
      setStatus(img.naturalWidth > 0 ? "ok" : "err");
    }
    return undefined;
  }, [src]);

  const showPlaceholder = !src || status !== "ok";
  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden bg-surface-muted ${className}`}
      style={style}
    >
      {showPlaceholder && (
        <span className="absolute inset-0 flex items-center justify-center text-faint" aria-hidden>
          <ImageIcon className="h-[42%] w-[42%] max-h-8 max-w-8 opacity-70" strokeWidth={1.6} />
        </span>
      )}
      {src ? (
        <img
          {...rest}
          key={src}
          ref={imgRef}
          src={src}
          alt={alt}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={draggable}
          onLoad={(e) => {
            setStatus("ok");
            onLoad?.(e);
          }}
          onError={(e) => {
            setStatus("err");
            onError?.(e);
          }}
          className={`${imgClassName} transition-opacity duration-200 ${
            status === "ok" ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
    </span>
  );
}

// Shared input styling — always uses CSS theme variables.
export const inputClass =
  "w-full rounded-2xl bg-surface-muted px-4 py-4 text-lg font-semibold text-primary outline-none ring-1 ring-border placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)]";

// ---- Screen scaffold -------------------------------------------------------

/** Full-height screen. `fit` tracks the visible viewport (iOS browser chrome)
 *  via --app-height and can scroll slightly instead of crushing content. */
export function Screen({ children, footer, fit = false, wide = false }) {
  const width = wide
    ? "max-w-md sm:max-w-2xl lg:max-w-5xl"
    : "max-w-md sm:max-w-xl lg:max-w-2xl";
  return (
    <div
      id="main"
      role="main"
      tabIndex={-1}
      className={`flex flex-col bg-transparent text-primary outline-none ${
        fit ? "app-screen-fit" : "min-h-[100svh] min-h-[var(--app-height,100svh)]"
      }`}
    >
      <div
        className={`mx-auto flex w-full ${width} min-h-0 flex-1 flex-col px-4 sm:px-6 ${
          fit
            ? "pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "safe-top"
        }`}
      >
        {children}
      </div>
      {footer && (
        <div className="safe-bottom sticky bottom-0 z-10 border-t border-theme bg-page px-4 py-3 shadow-theme sm:px-6">
          <div className={`mx-auto w-full ${width}`}>{footer}</div>
        </div>
      )}
    </div>
  );
}

// Every player gets their own color; every screen reads it from here.
const TonesContext = createContext({});

export function TonesProvider({ players, children }) {
  const key = (players || []).map((p) => p.id).sort().join("|");
  const tones = useMemo(() => assignTones(key ? key.split("|") : [], playerToneOrder), [key]);
  return <TonesContext.Provider value={tones}>{children}</TonesContext.Provider>;
}

export function usePlayerTones() {
  return useContext(TonesContext);
}

/** One distinct color per card, stable for the whole round. */
export function useCardTones(cards) {
  const key = (cards || []).map((c) => c.id).join("|");
  return useMemo(() => assignTones(key ? key.split("|") : []), [key]);
}

export function Brand({ small }) {
  return (
    <div className="flex items-center justify-center gap-2">
      <span
        className={`emoji-clip inline-flex shrink-0 items-center justify-center ${small ? "h-6 w-6" : "h-12 w-12"}`}
        aria-hidden
      >
        <span className={small ? "emoji-glyph emoji-glyph-brand-sm" : "emoji-glyph emoji-glyph-brand"}>
          🤝
        </span>
      </span>
      <h1
        className={
          (small ? "text-2xl" : "text-4xl") +
          " piko-text font-black tracking-tight text-primary"
        }
      >
        Piko
      </h1>
    </div>
  );
}

// ---- Buttons ---------------------------------------------------------------

export function Spinner({ className = "h-4 w-4" }) {
  return (
    <motion.span
      aria-hidden
      className={`inline-block shrink-0 rounded-full border-2 border-current border-t-transparent ${className}`}
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }}
    />
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}) {
  const base =
    "inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] font-bold transition active:scale-95 disabled:cursor-not-allowed";
  const variants = {
    primary:
      "bg-accent text-on-accent shadow-md ring-1 ring-border hover:bg-[var(--color-accent-hover)] disabled:opacity-60",
    secondary:
      "bg-surface-muted text-primary shadow-sm ring-1 ring-border hover:bg-surface",
    ghost: "bg-transparent text-soft hover:bg-surface-muted",
    danger:
      "bg-[var(--color-danger)] text-on-dark hover:opacity-90",
  };
  return (
    <button type="button" className={`${base} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

// ---- Player avatar ---------------------------------------------------------

export function playerColor(id, name) {
  return swatchFor(id || name || "?");
}

export function Avatar({ name, id, size = "md" }) {
  const tones = useContext(TonesContext);
  const color = tones[id] || playerColor(id, name);
  const ink = swatchInk(color);
  const sizes = {
    sm: "h-9 w-9 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
  };
  const initials = (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
  return (
    <div
      style={{ backgroundColor: color, color: ink }}
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${sizes[size]}`}
      aria-hidden="true"
    >
      {initials || "?"}
    </div>
  );
}

// ---- Card faces ------------------------------------------------------------

/** Photo or emoji in a fixed square so iOS emoji and images match. */
export function CardMedia({ card, size = "md", className = "", imgClassName = "" }) {
  if (!card) return null;
  const box =
    size === "sm"
      ? "h-8 w-8 rounded-md"
      : size === "compact"
        ? "h-10 w-10 rounded-xl"
          : size === "xl"
            ? "h-24 w-24 rounded-xl"
          : size === "lg"
          ? "h-16 w-16 rounded-xl"
          : size === "fill" || size === "rank"
            ? "h-full w-full min-h-0 min-w-0 rounded-xl"
            : "h-14 w-14 rounded-xl";
  const emojiClass =
    size === "sm"
      ? "emoji-tile emoji-tile-sm"
      : size === "rank"
        ? "emoji-tile emoji-tile-rank"
        : size === "xl"
        ? "emoji-tile emoji-tile-xl"
        : size === "lg" || size === "fill"
          ? "emoji-tile emoji-tile-lg"
          : "emoji-tile";
  if (card.type === "image") {
    return (
      <SafeImage
        src={resolveSrc(card.src)}
        alt={card.label || ""}
        className={`overflow-hidden ring-1 ring-border ${size === "rank" ? "" : "shrink-0"} ${box} ${className}`}
        imgClassName={`h-full w-full object-cover ${imgClassName}`}
      />
    );
  }
  if (card.emoji) {
    return (
      <span
        className={`emoji-clip flex items-center justify-center overflow-hidden bg-surface-muted ring-1 ring-border ${size === "rank" ? "" : "shrink-0"} ${box} ${className}`}
        aria-hidden
      >
        <span className={emojiClass}>{card.emoji}</span>
      </span>
    );
  }
  return null;
}

export function CardFace({ card, rank, compact, onZoom, tone, size }) {
  if (!card) return null;
  const media = <CardMedia card={card} size={size || (compact ? "compact" : "lg")} />;
  return (
    <div className="flex items-center gap-3">
      {rank != null && (
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent"
          style={tone ? { backgroundColor: tone, backgroundImage: "none" } : undefined}
        >
          {rank}
        </span>
      )}
      {media &&
        (onZoom ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onZoom(card);
            }}
            aria-label={card.label || undefined}
            className="shrink-0 cursor-zoom-in"
          >
            {media}
          </button>
        ) : (
          media
        ))}
      {card.label && (
        <span
          className={`min-w-0 flex-1 truncate font-semibold text-primary ${
            media ? "text-base" : "py-1 text-lg"
          }`}
        >
          {card.label}
        </span>
      )}
    </div>
  );
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function ZoomableImage({ src, alt }) {
  const [t, setT] = useState({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const transformRef = useRef(t);
  transformRef.current = t;

  // Fresh gesture state whenever the enlarged image changes (iOS reuses the overlay).
  useEffect(() => {
    setT({ scale: 1, x: 0, y: 0 });
    pointers.current.clear();
    gesture.current = null;
  }, [src]);

  function onPointerDown(e) {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const cur = transformRef.current;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        type: "pinch",
        startDist: dist(a, b) || 1,
        startScale: cur.scale,
      };
    } else {
      gesture.current = {
        type: "pan",
        px: e.clientX,
        py: e.clientY,
        startX: cur.x,
        startY: cur.y,
      };
    }
  }

  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.type === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const scale = clamp(g.startScale * (dist(a, b) / g.startDist), 1, 5);
      setT((p) => ({ ...p, scale }));
    } else if (g.type === "pan" && transformRef.current.scale > 1) {
      setT({
        scale: transformRef.current.scale,
        x: g.startX + (e.clientX - g.px),
        y: g.startY + (e.clientY - g.py),
      });
    }
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      gesture.current = null;
      setT((p) => (p.scale <= 1.03 ? { scale: 1, x: 0, y: 0 } : p));
    } else {
      const [pt] = [...pointers.current.values()];
      const cur = transformRef.current;
      gesture.current = {
        type: "pan",
        px: pt.x,
        py: pt.y,
        startX: cur.x,
        startY: cur.y,
      };
    }
  }

  return (
    <div
      className="flex max-h-[min(62dvh,560px)] w-full touch-none items-center justify-center overflow-hidden"
      style={{ touchAction: "none", WebkitUserSelect: "none" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => setT({ scale: 1, x: 0, y: 0 })}
    >
      <SafeImage
        src={src}
        alt={alt}
        className="max-h-[min(62dvh,560px)] w-full bg-transparent"
        imgClassName="max-h-[min(62dvh,560px)] w-full select-none object-contain"
        style={{
          transform: `translate(${t.x}px, ${t.y}px) scale(${t.scale})`,
          touchAction: "none",
        }}
      />
    </div>
  );
}

export function Lightbox({ card, onClose, footer = null }) {
  const { t } = useI18n();

  useEffect(() => {
    if (!card) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [card, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {card && (
        <motion.div
          key="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={card.label || t("light.close")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-overlay px-4 pt-[max(1rem,env(safe-area-inset-top))]"
          style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        >
          <motion.div
            initial={{ scale: 0.92 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.92 }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-surface-muted ring-1 ring-border"
          >
            {card.type === "image" ? (
              <ZoomableImage src={resolveSrc(card.src)} alt={card.label || ""} />
            ) : (
              <div className="flex aspect-square w-full max-h-[min(62dvh,560px)] flex-col items-center justify-center gap-3 bg-surface-muted px-4 py-5">
                {card.emoji && (
                  <span className="emoji-clip emoji-zoom flex shrink-0 items-center justify-center overflow-hidden" aria-hidden>
                    <span className="emoji-glyph emoji-glyph-zoom">{card.emoji}</span>
                  </span>
                )}
                {card.label && (
                  <span className="shrink-0 px-4 text-center text-2xl font-bold text-primary sm:text-3xl">
                    {card.label}
                  </span>
                )}
              </div>
            )}
            <div className="flex justify-center px-4 pb-3 pt-2">
              <button
                type="button"
                autoFocus
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-surface px-4 py-2 text-sm font-bold text-primary ring-1 ring-border"
              >
                <X className="h-5 w-5" /> {t("light.close")}
              </button>
            </div>
          </motion.div>
          {card.label && card.type === "image" && (
            <p className="mt-3 text-base font-semibold text-on-dark">{card.label}</p>
          )}
          {footer}
          <p className="mt-2 text-sm text-on-dark opacity-80">
            {card.type === "image" ? t("light.zoomHint") : t("light.tapClose")}
          </p>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ---- Misc ------------------------------------------------------------------

export function Pill({ children, tone = "slate" }) {
  const tones = {
    slate: "bg-surface text-soft ring-border",
    green: "bg-[color-mix(in_srgb,var(--color-success)_15%,transparent)] text-success ring-[color-mix(in_srgb,var(--color-success)_30%,transparent)]",
    violet:
      "bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] text-accent ring-[color-mix(in_srgb,var(--color-accent)_30%,transparent)]",
    amber: "bg-surface text-primary ring-border",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function ConnectionBadge({ status }) {
  const { t } = useI18n();
  if (status === "open") return null;
  const labels = {
    connecting: t("net.connecting"),
    reconnecting: t("net.reconnecting"),
    closed: t("net.closed"),
  };
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-50 bg-accent py-1.5 text-center text-xs font-bold text-on-accent"
    >
      {labels[status] || status}
    </div>
  );
}
