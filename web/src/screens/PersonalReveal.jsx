import { useMemo, useState } from "react";
import { ArrowRight, Flag } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, CardMedia, Pill, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";

// PersonalReveal shows every player's own order, stacked, without asking
// anyone to pick a person first. Scores come from the server. A player whose
// phone dropped stays on the round ranking, marked away, until they leave.
export default function PersonalReveal({ state, myId, nextRound, endGame, isHost }) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const players = state.players || [];
  const lockedIn = state.lockedIn || {};
  const result = state.result || { roundScore: {} };
  const roundScore = result.roundScore || {};
  const tones = useCardTones(state.cards);
  const playerTones = usePlayerTones();
  const mine = lockedIn[myId] || [];

  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const ranked = [...players].sort(
    (a, b) => (roundScore[b.id] ?? 0) - (roundScore[a.id] ?? 0) || a.name.localeCompare(b.name)
  );
  const orders = ranked.filter((p) => (lockedIn[p.id] || []).length);

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />
      <div className="mb-4 min-w-0 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-accent">
          {t("reveal.round", { round: state.round })}
        </p>
        <h2 className="mt-1 break-words text-2xl font-black text-primary">{t("reveal.compareTitle")}</h2>
        <p className="mt-2 break-words text-base font-bold leading-snug text-primary">{state.prompt}</p>
        <p className="mt-1 text-sm text-muted">{t("reveal.compareHint")}</p>
      </div>

      <p className="mb-2 text-sm font-bold text-soft">{t("reveal.compareOrders")}</p>
      <div className="mb-5 flex min-w-0 flex-col gap-3">
        {orders.map((p) => {
          const order = lockedIn[p.id] || [];
          const away = p.connected === false;
          return (
            <section
              key={p.id}
              style={{ "--paper": playerTones[p.id] }}
              className={`paper min-w-0 rounded-2xl p-3 ${away ? "opacity-60" : ""} ${
                p.id === myId ? "ring-2 ring-[var(--color-accent-text)]" : ""
              }`}
            >
              <div className="mb-2 flex min-w-0 items-center gap-2">
                <Avatar name={p.name} id={p.id} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                  {p.name}
                  {p.id === myId ? ` ${t("reveal.you")}` : ""}
                </span>
                {away && <Pill>{t("lobby.away")}</Pill>}
                <span className="shrink-0 text-sm font-bold text-muted">
                  {t("reveal.compareScore", { n: roundScore[p.id] ?? 0 })}
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {order.map((id, i) => {
                  const card = cardById[id];
                  const ok = p.id !== myId && mine[i] === id;
                  return (
                    <li
                      key={`${p.id}-${id}-${i}`}
                      className={`paper rounded-xl px-3 py-2 ${ok ? "ring-2 ring-success" : ""}`}
                      style={{ "--paper": tones[id] || playerTones[p.id] }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-primary">
                          {i + 1}
                        </span>
                        {(card?.type === "image" || card?.emoji) && (
                          <button
                            type="button"
                            onClick={() => setEnlarged(card)}
                            aria-label={t("a11y.enlarge", { label: card?.label || t("reveal.aPhoto") })}
                            className="shrink-0 cursor-zoom-in"
                          >
                            <CardMedia card={card} size="compact" />
                          </button>
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">
                          {card?.label}
                        </span>
                        {ok && (
                          <span className="shrink-0 text-xs font-bold text-success">{t("reveal.sameSpot")}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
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
