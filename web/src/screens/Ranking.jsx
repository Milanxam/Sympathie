import { useEffect, useMemo, useRef, useState } from "react";
import { Reorder } from "framer-motion";
import { Check, Eye, GripVertical, Lock } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, CardMedia, useCardTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";
import { swatchInk } from "../theme.js";

function CardWash({ card }) {
  if (!card) return null;
  if (card.type === "image" && card.src) {
    return (
      <span className="rank-card-wash" aria-hidden="true">
        <img src={resolveSrc(card.src)} alt="" draggable={false} />
      </span>
    );
  }
  if (card.emoji) {
    return (
      <span className="rank-card-wash" aria-hidden="true">
        <span className="rank-card-emoji">{card.emoji}</span>
      </span>
    );
  }
  return null;
}

// One draggable row. The whole card reorders, including the picture.
// A short tap on the picture enlarges it; a drag does not.
function RankRow({ card, index, total, onZoom, onMove, color }) {
  const { t } = useI18n();
  const tap = useRef({ x: 0, y: 0, moved: false });
  if (!card) return null;
  const hasMedia = card.type === "image" || Boolean(card.emoji);
  const label = card.label || t("reveal.aPhoto");
  function onKeyDown(e) {
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      onMove(index, index - 1);
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      onMove(index, index + 1);
    }
  }
  function markTap(e) {
    tap.current = { x: e.clientX, y: e.clientY, moved: false };
  }
  function trackTap(e) {
    const start = tap.current;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) start.moved = true;
  }
  function zoom(e) {
    e.stopPropagation();
    if (tap.current.moved) return;
    onZoom(card);
  }
  return (
    <Reorder.Item
      value={card.id}
      tabIndex={0}
      role="listitem"
      data-rank-id={card.id}
      aria-label={t("a11y.position", { label, n: index + 1, total })}
      onKeyDown={onKeyDown}
      className="flex min-h-0 min-w-0 flex-1 cursor-grab touch-none select-none active:cursor-grabbing"
      whileDrag={{ scale: 1.02 }}
    >
      <div
        className="paper rank-card relative flex h-full min-h-0 w-full min-w-0 items-center gap-2 rounded-2xl px-2.5 py-1"
        style={{ "--paper": color }}
      >
        <CardWash card={card} />
        <span
          className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-bold"
          style={{ color: swatchInk(color) }}
        >
          {index + 1}
        </span>
        {hasMedia && (
          <button
            type="button"
            onPointerDown={markTap}
            onPointerMove={trackTap}
            onClick={zoom}
            aria-label={t("a11y.enlarge", { label })}
            className="rank-media relative z-10 cursor-zoom-in"
          >
            <CardMedia card={card} size="rank" className="h-full w-full" />
          </button>
        )}
        <span
          className={`relative z-10 min-w-0 flex-1 font-semibold text-primary ${
            hasMedia
              ? total <= 3
                ? "line-clamp-3 break-words text-base leading-tight sm:text-lg"
                : "line-clamp-2 break-words text-sm leading-tight sm:text-base"
              : "line-clamp-2 break-words text-base sm:text-lg"
          }`}
        >
          {card.label}
        </span>
        <span className="relative z-10 shrink-0 p-1.5 text-soft" aria-hidden="true" title={t("rank.drag")}>
          <GripVertical className="h-5 w-5" />
        </span>
      </div>
    </Reorder.Item>
  );
}

function roleTitle(t, { personal, isRanker, rankerName }) {
  if (personal) return t("rank.personalNow");
  if (isRanker) return t("rank.youNow");
  return t("rank.guessNow", { name: rankerName });
}

// Ranking lets each player privately order the cards and lock in. The ranker
// sets the secret "answer"; everyone else is guessing the ranker's order. It
// never shows other players' orders (those arrive at reveal).
export default function Ranking({ state, myId, rankerId, isRanker, lockIn }) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);

  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const tones = useCardTones(state.cards);
  const signature = (state.cards || []).map((c) => c.id).join("|");
  const storeKey = `sympathie.order.${myId}.${state.round}.${signature}`;
  const [order, setOrder] = useState(() => (state.cards || []).map((c) => c.id));

  function submit() {
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(order));
    } catch {
      /* private mode */
    }
    lockIn(order);
  }

  function moveCard(from, to) {
    if (to < 0 || to >= order.length || from === to) return;
    const id = order[from];
    setOrder((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    requestAnimationFrame(() => {
      document.querySelector(`[data-rank-id="${id}"]`)?.focus();
    });
  }

  useEffect(() => {
    setOrder((state.cards || []).map((c) => c.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const personal = state.mode === "personal";
  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");

  const lockedIds = state.lockedIn || {};
  const hasLocked = Object.prototype.hasOwnProperty.call(lockedIds, myId);
  const lockedCount = Object.keys(lockedIds).length;
  const total = (state.players || []).length;
  const others = (state.players || []).filter((p) => p.id !== myId);
  const title = roleTitle(t, { personal, isRanker, rankerName });

  if (hasLocked) {
    let myOrder = order;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey) || "null");
      if (Array.isArray(saved) && saved.length === order.length) myOrder = saved;
    } catch {
      /* ignore */
    }
    if (lockedIds[myId]?.length) myOrder = lockedIds[myId];
    return (
      <Screen>
        <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />
        <div className="mb-4">
          <Brand small />
        </div>
        <div className="rounded-3xl bg-surface p-6 text-center ring-1 ring-border">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-success-strong text-success">
            <Check className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold text-primary">{t("rank.locked")}</h2>
          <p className="mt-1 text-muted">
            {t("rank.waiting", { done: lockedCount, total })}
          </p>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-xl font-black leading-tight text-primary">
            {personal || isRanker
              ? t(personal ? "rank.personalOrder" : "rank.yourOrder")
              : t("rank.yourGuess", { name: rankerName })}
          </p>
          <ul className="flex flex-col gap-2 opacity-90">
            {myOrder.map((id, i) => (
              <li
                key={`${id}-${i}`}
                className="paper relative rounded-xl px-3 py-2"
                style={{ "--paper": tones[id] }}
              >
                <CardWash card={cardById[id]} />
                <div className="relative z-10 flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  {(cardById[id]?.type === "image" || cardById[id]?.emoji) && (
                    <button
                      type="button"
                      onClick={() => setEnlarged(cardById[id])}
                      aria-label={t("a11y.enlarge", { label: cardById[id]?.label || t("reveal.aPhoto") })}
                      className="shrink-0 cursor-zoom-in"
                    >
                      <CardMedia card={cardById[id]} size={myOrder.length <= 3 ? "lg" : "md"} />
                    </button>
                  )}
                  <span className="truncate text-sm font-semibold text-primary">
                    {cardById[id]?.label}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {others.map((p) => {
            const done = Object.prototype.hasOwnProperty.call(lockedIds, p.id);
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 ring-1 ${
                  done
                    ? "bg-success-muted ring-success-muted"
                    : "bg-surface-muted ring-border"
                }`}
              >
                <Avatar name={p.name} id={p.id} size="sm" />
                <span className="text-sm font-semibold text-primary">
                  {p.name}
                  {p.connected === false ? ` · ${t("lobby.away")}` : ""}
                </span>
                {done && <Check className="h-4 w-4 text-success" />}
              </div>
            );
          })}
        </div>
      </Screen>
    );
  }

  return (
    <Screen fit wide>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col pt-8 sm:max-w-2xl lg:max-w-3xl land:max-w-none land:flex-row land:gap-5 land:pt-0">
      <div className="flex shrink-0 flex-col land:w-[42%] land:justify-center">
      <div
        className={`paper mb-3 shrink-0 rounded-2xl p-3 ${
          personal || isRanker ? "[--paper:var(--color-accent-soft)]" : ""
        }`}
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
          {personal || isRanker ? <Eye className="h-3.5 w-3.5" /> : null}
          {personal || isRanker
            ? personal
              ? t("rank.personalYou", { round: state.round })
              : t("rank.youRank", { round: state.round })
            : t("rank.round", { round: state.round })}
        </p>
        <p className="mt-1 text-2xl font-black leading-tight text-primary sm:text-3xl">{title}</p>
        <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-soft">{state.prompt}</p>
      </div>
      <div className="mt-2 hidden shrink-0 land:block">
        <Button onClick={submit}>
          <Lock className="h-5 w-5" />{" "}
          {personal || isRanker ? t("rank.lock") : t("rank.guess")}
        </Button>
        <p className="mt-2 text-center text-xs text-faint">
          {t("rank.ready", { done: lockedCount, total })}
        </p>
      </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col land:pb-2">
      <p className="mb-1 shrink-0 text-xs text-muted">
        {t("rank.dragHint")}
      </p>

      <Reorder.Group
        axis="y"
        values={order}
        onReorder={setOrder}
        role="list"
        aria-label={t("rank.dragHint")}
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
      >
        {order.map((id, index) => (
          <RankRow
            key={id}
            card={cardById[id]}
            index={index}
            total={order.length}
            onZoom={setEnlarged}
            onMove={moveCard}
            color={tones[id]}
          />
        ))}
      </Reorder.Group>

      <div className="mt-2 shrink-0 pb-3 land:hidden">
        <Button onClick={submit}>
          <Lock className="h-5 w-5" />{" "}
          {personal || isRanker ? t("rank.lock") : t("rank.guess")}
        </Button>
        <p className="mt-2 text-center text-xs text-faint">
          {t("rank.ready", { done: lockedCount, total })}
        </p>
      </div>
      </div>
      </div>
    </Screen>
  );
}
