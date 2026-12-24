import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Flag, Megaphone } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, SafeImage, Pill, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";

// Same face classic mode uses for another player's ranking thumbs.
function Face({ card }) {
  if (card?.type === "image") {
    return <SafeImage src={resolveSrc(card.src)} alt="" className="h-full w-full" imgClassName="h-full w-full object-cover" />;
  }
  if (card?.emoji) {
    return (
      <span className="emoji-clip flex h-full w-full items-center justify-center overflow-hidden" aria-hidden>
        <span className="emoji-tile emoji-tile-lg">{card.emoji}</span>
      </span>
    );
  }
  return (
    <span className="line-clamp-3 break-words px-1 text-center text-[11px] font-semibold leading-tight text-primary [overflow-wrap:anywhere]">
      {card?.label}
    </span>
  );
}

// PersonalReveal shows every player's own order, stacked, without asking
// anyone to pick a person first. Each ranking is a horizontal row of cards,
// the same shape classic mode uses for another player's order. Scores come
// from the server. A player whose phone dropped stays on the round ranking,
// marked away, until they leave.
export default function PersonalReveal({
  state,
  myId,
  nextRound,
  endGame,
  isHost,
  callOut,
  resolveCallout,
}) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const players = state.players || [];
  const lockedIn = state.lockedIn || {};
  const result = state.result || { roundScore: {} };
  const roundScore = result.roundScore || {};
  const tones = useCardTones(state.cards);
  const playerTones = usePlayerTones();
  const mine = lockedIn[myId] || [];
  const callouts = state.callouts || [];
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";

  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const cardText = (id) => {
    const c = cardById[id];
    return c?.label || (c?.type === "image" ? t("reveal.aPhoto") : c?.emoji) || "?";
  };

  const ranked = [...players].sort(
    (a, b) => (roundScore[b.id] ?? 0) - (roundScore[a.id] ?? 0) || a.name.localeCompare(b.name)
  );
  const orders = ranked.filter((p) => (lockedIn[p.id] || []).length);

  const seenCallouts = useRef(new Set(callouts.map((c) => c.id)));
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    const fresh = callouts.filter((c) => !seenCallouts.current.has(c.id));
    if (!fresh.length) return undefined;
    fresh.forEach((c) => seenCallouts.current.add(c.id));
    const mineCalled = fresh.filter((c) => c.owner === myId);
    if (mineCalled.length) navigator.vibrate?.(120);
    const added = fresh
      .filter((c) => c.owner !== myId)
      .map((c) => ({
        id: c.id,
        text: t("reveal.calledOut", {
          name: nameOf(c.by),
          card: cardText(c.cardId),
          ranker: nameOf(c.owner),
        }),
      }));
    if (added.length) {
      setToasts((prev) => [...prev, ...added]);
      setTimeout(
        () => setToasts((prev) => prev.filter((x) => !added.some((a) => a.id === x.id))),
        6000
      );
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callouts.length]);

  const pending = callouts.filter((c) => !c.done && c.owner === myId);
  const prompt = pending[0] || null;
  const myOrder = lockedIn[myId] || [];

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />

      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-center gap-2">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="anim-pop flex max-w-md items-center gap-2 rounded-2xl bg-surface px-4 py-2.5 text-sm font-bold text-primary shadow-lg ring-2 ring-[var(--color-danger)]"
            >
              <Megaphone className="h-4 w-4 shrink-0 text-[var(--color-danger)]" />
              <span className="min-w-0 break-words">{toast.text}</span>
            </div>
          ))}
        </div>
      )}

      {prompt && (
        <div className="fixed inset-x-3 top-3 z-50 mx-auto max-w-md">
          <div className="anim-pop rounded-2xl bg-surface p-4 shadow-xl ring-2 ring-[var(--color-danger)]">
            <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-[var(--color-danger)]">
              <Megaphone className="h-4 w-4" /> {t("reveal.explainTitle")}
              {pending.length > 1 && (
                <span className="ml-auto rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-soft">
                  +{pending.length - 1}
                </span>
              )}
            </p>
            <div className="mt-2 flex items-center gap-3">
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl ring-2 ring-[var(--color-danger)]"
                style={{ backgroundColor: tones[prompt.cardId] }}
              >
                <Face card={cardById[prompt.cardId]} />
              </div>
              <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-primary">
                {t("reveal.explainBody", {
                  name: nameOf(prompt.by),
                  card: cardText(prompt.cardId),
                  pos: myOrder.indexOf(prompt.cardId) + 1,
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => resolveCallout(prompt.id)}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 text-sm font-black text-on-accent ring-1 ring-border active:scale-[0.98]"
            >
              <Check className="h-4 w-4" /> {t("reveal.explained")}
            </button>
          </div>
        </div>
      )}

      <div className="mb-4 min-w-0 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-accent">
          {t("reveal.round", { round: state.round })}
        </p>
        <h2 className="mt-1 break-words text-2xl font-black text-primary">{t("reveal.compareTitle")}</h2>
        <p className="mt-2 break-words text-base font-bold leading-snug text-primary">{state.prompt}</p>
        <p className="mt-1 text-sm text-muted">{t("reveal.compareHint")}</p>
        <p className="mt-1 text-sm text-muted">{t("reveal.compareCalloutHint")}</p>
      </div>

      <p className="mb-2 text-sm font-bold text-soft">{t("reveal.compareOrders")}</p>
      <div className="mb-5 flex min-w-0 flex-col gap-3">
        {orders.map((p) => {
          const order = lockedIn[p.id] || [];
          const away = p.connected === false;
          const own = p.id === myId;
          return (
            <section
              key={p.id}
              style={{ "--paper": playerTones[p.id] }}
              className={`paper min-w-0 rounded-2xl p-3 ${away ? "opacity-60" : ""} ${
                own ? "ring-2 ring-[var(--color-accent-text)]" : ""
              }`}
            >
              <div className="mb-2 flex min-w-0 items-center gap-2">
                <Avatar name={p.name} id={p.id} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                  {p.name}
                  {own ? ` ${t("reveal.you")}` : ""}
                </span>
                {away && <Pill>{t("lobby.away")}</Pill>}
                <span className="shrink-0 text-sm font-bold text-muted">
                  {t("reveal.compareScore", { n: roundScore[p.id] ?? 0 })}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {order.map((id, i) => {
                  const card = cardById[id];
                  const ok = !own && mine[i] === id;
                  const calls = callouts.filter((c) => c.cardId === id && c.owner === p.id);
                  const mineCalled = calls.some((c) => c.by === myId);
                  const canCall = !own && Boolean(players.find((x) => x.id === myId));
                  return (
                    <div key={`${p.id}-${id}-${i}`} className="flex min-w-0 flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEnlarged(card)}
                        aria-label={card?.label || undefined}
                        style={{ backgroundColor: tones[id] }}
                        className={`relative flex aspect-square w-full min-w-0 items-center justify-center overflow-hidden rounded-lg ring-2 ${
                          ok ? "ring-success" : "ring-border"
                        } ${calls.some((c) => !c.done) ? "callout-ring" : ""}`}
                      >
                        <Face card={card} />
                        <span className="absolute left-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-surface text-[10px] font-bold text-primary">
                          {i + 1}
                        </span>
                        {ok && (
                          <span className="absolute bottom-0 right-0 rounded-tl bg-success p-0.5">
                            <Check className="h-3 w-3 text-on-dark" />
                          </span>
                        )}
                      </button>
                      {canCall && (
                        <button
                          type="button"
                          disabled={mineCalled}
                          onClick={() => callOut(id, p.id)}
                          aria-label={t("reveal.callOut")}
                          title={t("reveal.callOut")}
                          className={`flex h-8 w-8 items-center justify-center rounded-full ring-1 ring-border transition active:scale-90 ${
                            mineCalled
                              ? "bg-[var(--color-danger)] text-on-dark"
                              : "bg-surface text-primary"
                          }`}
                        >
                          <Megaphone className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {!canCall && calls.length > 0 && (
                        <span className="flex h-8 items-center gap-1 rounded-full bg-surface px-2 text-xs font-black text-primary ring-1 ring-border">
                          <Megaphone className="h-3.5 w-3.5" /> {calls.length}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {order.some((id) => callouts.some((c) => c.cardId === id && c.owner === p.id)) && (
                <p className="mt-2 break-words text-xs font-semibold text-primary">
                  {t("reveal.calledBy", {
                    names: [
                      ...new Set(
                        callouts.filter((c) => c.owner === p.id).map((c) => nameOf(c.by))
                      ),
                    ].join(", "),
                  })}
                </p>
              )}
            </section>
          );
        })}
      </div>

      <p className="mb-2 text-sm font-bold text-soft">{t("reveal.compareBoard")}</p>
      <ul className="mb-4 flex flex-col gap-2">
        {ranked.map((p) => {
          const away = p.connected === false;
          return (
            <li
              key={p.id}
              style={{ "--paper": playerTones[p.id] }}
              className={`paper flex min-w-0 items-center gap-3 rounded-2xl px-4 py-3 ${away ? "opacity-60" : ""}`}
            >
              <Avatar name={p.name} id={p.id} />
              <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                {p.name}
                {p.id === myId ? ` ${t("reveal.you")}` : ""}
              </span>
              {away && <Pill>{t("lobby.away")}</Pill>}
              <span className="shrink-0 text-sm font-bold text-muted">
                {t("reveal.compareScore", { n: roundScore[p.id] ?? 0 })}
              </span>
            </li>
          );
        })}
      </ul>

      {isHost ? (
        <div className="mt-2 flex flex-col gap-3 pb-4">
          <Button onClick={nextRound}>
            <ArrowRight className="h-5 w-5" /> {t("reveal.next")}
          </Button>
          <Button variant="secondary" onClick={endGame}>
            <Flag className="h-5 w-5" /> {t("reveal.end")}
          </Button>
        </div>
      ) : (
        <p className="mt-2 pb-4 text-center text-sm text-muted">{t("reveal.waitHost")}</p>
      )}
    </Screen>
  );
}
