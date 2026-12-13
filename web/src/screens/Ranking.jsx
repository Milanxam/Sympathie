import { useEffect, useMemo, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { Check, Eye, GripVertical, Lock } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";
import { swatchFor, swatchInk } from "../theme.js";

// One draggable row. Reordering is driven only by the grip handle, so tapping
// the card media instead opens the lightbox.
function RankRow({ card, index, onZoom }) {
  const { t } = useI18n();
  const controls = useDragControls();
  if (!card) return null;
  const color = swatchFor(card.id);
  return (
    <Reorder.Item
      value={card.id}
      dragListener={false}
      dragControls={controls}
      className="flex min-h-0 flex-1 select-none"
      whileDrag={{ scale: 1.02 }}
    >
      <div
        className="flex h-full min-h-0 w-full items-center gap-2 rounded-2xl px-2 py-1 ring-1 ring-border"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 72%, white)` }}
      >
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
          style={{ backgroundColor: color, color: swatchInk(color) }}
        >
          {index + 1}
        </span>
        <button
          type="button"
          onClick={() => onZoom(card)}
          className="flex h-full max-h-full min-h-0 shrink-0 cursor-zoom-in items-center"
        >
          {card.type === "image" ? (
            <img
              src={resolveSrc(card.src)}
              alt={card.label || ""}
              className="aspect-square h-full max-h-full w-auto rounded-xl object-cover ring-1 ring-border"
            />
          ) : (
            <span className="flex aspect-square h-full max-h-full items-center justify-center text-4xl">
              {card.emoji || card.label?.slice(0, 1)}
            </span>
          )}
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">
          {card.label}
        </span>
        <button
          onPointerDown={(e) => controls.start(e)}
          className="cursor-grab touch-none rounded-lg p-2 text-faint active:cursor-grabbing"
          aria-label={t("rank.drag")}
        >
          <GripVertical className="h-5 w-5" />
        </button>
      </div>
    </Reorder.Item>
  );
}

// Ranking lets each player privately order the 5 cards and lock in. The ranker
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

  const signature = (state.cards || []).map((c) => c.id).join("|");
  const [order, setOrder] = useState(() => (state.cards || []).map((c) => c.id));

  useEffect(() => {
    setOrder((state.cards || []).map((c) => c.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");

  const lockedIds = state.lockedIn || {};
  const hasLocked = Object.prototype.hasOwnProperty.call(lockedIds, myId);
  const lockedCount = Object.keys(lockedIds).length;
  const total = (state.players || []).length;
  const others = (state.players || []).filter((p) => p.id !== myId);

  if (hasLocked) {
    const myOrder = lockedIds[myId] || order;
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
          <p className="mb-2 text-sm font-semibold text-muted">
            {isRanker
              ? t("rank.yourOrder")
              : t("rank.yourGuess", { name: rankerName })}
          </p>
          <ul className="flex flex-col gap-2 opacity-80">
            {myOrder.map((id, i) => (
              <li
                key={`${id}-${i}`}
                className="rounded-xl bg-surface px-3 py-2 ring-1 ring-border"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-muted text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEnlarged(cardById[id])}
                    className="shrink-0 cursor-zoom-in"
                  >
                    {cardById[id]?.type === "image" ? (
                      <img
                        src={resolveSrc(cardById[id]?.src)}
                        alt=""
                        className="h-9 w-9 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="text-2xl">{cardById[id]?.emoji}</span>
                    )}
                  </button>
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
    <Screen fit>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />
      <div className="mb-2 shrink-0">
        <Brand small />
      </div>
      <div
        className={`mb-2 shrink-0 rounded-2xl p-3 ring-1 ${
          isRanker
            ? "bg-accent-muted ring-accent-muted"
            : "bg-surface ring-border"
        }`}
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
          {isRanker ? (
            <>
              <Eye className="h-3.5 w-3.5" /> {t("rank.youRank", { round: state.round })}
            </>
          ) : (
            <>{t("rank.round", { round: state.round })}</>
          )}
        </p>
        <p className="mt-1 line-clamp-2 text-base font-bold leading-snug text-primary">{state.prompt}</p>
        <p className="mt-1 text-sm text-muted">
          {isRanker
            ? t("rank.youHint")
            : t("rank.guessHint", { name: rankerName })}
        </p>
      </div>

      <p className="mb-1 shrink-0 text-xs text-muted">
        {t("rank.dragHint")}
      </p>

      <Reorder.Group
        axis="y"
        values={order}
        onReorder={setOrder}
        className="flex min-h-0 flex-1 flex-col gap-1.5"
      >
        {order.map((id, index) => (
          <RankRow
            key={id}
            card={cardById[id]}
            index={index}
            onZoom={setEnlarged}
          />
        ))}
      </Reorder.Group>

      <div className="mt-2 shrink-0 pb-3">
        <Button onClick={() => lockIn(order)}>
          <Lock className="h-5 w-5" />{" "}
          {isRanker ? t("rank.lock") : t("rank.guess")}
        </Button>
        <p className="mt-2 text-center text-xs text-faint">
          {t("rank.ready", { done: lockedCount, total })}
        </p>
      </div>
    </Screen>
  );
}
