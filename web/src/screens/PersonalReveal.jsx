import { useMemo, useState } from "react";
import { ArrowRight, Flag } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, CardMedia, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";

function matchCount(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0);
  let s = 0;
  for (let i = 0; i < n; i += 1) {
    if (a[i] === b[i]) s += 1;
  }
  return s;
}

// PersonalReveal shows every player's own order and lets anyone compare theirs
// with another player's. Scores come from the server.
export default function PersonalReveal({ state, myId, nextRound, endGame, isHost }) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const players = state.players || [];
  const lockedIn = state.lockedIn || {};
  const result = state.result || { roundScore: {} };
  const roundScore = result.roundScore || {};
  const tones = useCardTones(state.cards);
  const playerTones = usePlayerTones();

  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const others = players.filter((p) => p.id !== myId && (lockedIn[p.id] || []).length);
  const [compareId, setCompareId] = useState(() => others[0]?.id || myId);
  const mine = lockedIn[myId] || [];
  const theirs = lockedIn[compareId] || [];
  const compared = players.find((p) => p.id === compareId);
  const same = compareId && compareId !== myId ? matchCount(mine, theirs) : mine.length;
  const total = (state.cards || []).length;

  const ranked = players
    .filter((p) => p.connected !== false)
    .sort(
      (a, b) => (roundScore[b.id] ?? 0) - (roundScore[a.id] ?? 0) || a.name.localeCompare(b.name)
    );

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />
      <div className="mb-4 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-accent">
          {t("reveal.round", { round: state.round })}
        </p>
        <h2 className="mt-1 text-2xl font-black text-primary">{t("reveal.compareTitle")}</h2>
        <p className="mt-2 text-base font-bold leading-snug text-primary">{state.prompt}</p>
        <p className="mt-1 text-sm text-muted">{t("reveal.compareHint")}</p>
      </div>

      {others.length > 0 && (
        <div className="mb-4 flex flex-wrap justify-center gap-2">
          {players
            .filter((p) => (lockedIn[p.id] || []).length)
            .map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === compareId}
                onClick={() => setCompareId(p.id)}
                className={`flex min-h-11 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ring-1 ${
                  p.id === compareId
                    ? "bg-accent text-on-accent ring-[var(--color-accent-text)]"
                    : "bg-surface-muted text-soft ring-border"
                }`}
              >
                <Avatar name={p.name} id={p.id} size="sm" />
                {p.name}
                {p.id === myId ? ` ${t("reveal.you")}` : ""}
              </button>
            ))}
        </div>
      )}

      {compareId && compareId !== myId && mine.length > 0 && (
        <p className="mb-3 text-center text-sm font-semibold text-primary">
          {t("reveal.matchWith", { name: compared?.name || "?", n: same, total })}
        </p>
      )}

      <ul className="mb-5 flex flex-col gap-2">
        {(theirs.length ? theirs : mine).map((id, i) => {
          const card = cardById[id];
          const ok = compareId !== myId && mine[i] === id;
          return (
            <li
              key={`${id}-${i}`}
              className={`paper rounded-xl px-3 py-2 ${ok ? "ring-2 ring-success" : ""}`}
              style={{ "--paper": tones[id] || playerTones[compareId] }}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-bold text-primary">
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
                {ok && <span className="text-xs font-bold text-success">{t("reveal.sameSpot")}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mb-2 text-sm font-bold text-soft">{t("reveal.compareBoard")}</p>
      <ul className="mb-4 flex flex-col gap-2">
        {ranked.map((p) => (
          <li
            key={p.id}
            style={{ "--paper": playerTones[p.id] }}
            className="paper flex items-center gap-3 rounded-2xl px-4 py-3"
          >
            <Avatar name={p.name} id={p.id} />
            <span className="min-w-0 flex-1 truncate font-semibold text-primary">
              {p.name}
              {p.id === myId ? ` ${t("reveal.you")}` : ""}
            </span>
            <span className="text-sm font-bold text-muted">
              {t("reveal.compareScore", { n: roundScore[p.id] ?? 0 })}
            </span>
          </li>
        ))}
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
