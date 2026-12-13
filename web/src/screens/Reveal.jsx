import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Crown, Eye, Flag } from "lucide-react";
import { Screen, Brand, Button, Avatar, CardFace, Lightbox, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";

// Reveal shows the ranker's real order and how well each guesser matched it.
// All values come from the server `result`; the client computes nothing except
// the per-position highlight for display.
export default function Reveal({
  state,
  myId,
  rankerId,
  nextRound,
  endGame,
  isHost,
}) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const result = state.result || { answer: [], roundScore: {} };
  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const tones = useCardTones(state.cards);
  const playerTones = usePlayerTones();
  const answer = result.answer || [];
  const lockedIn = state.lockedIn || {};
  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");

  const guessers = (state.players || []).filter((p) => p.id !== rankerId);
  const me = (state.players || []).find((p) => p.id === myId);
  const myRound = result.roundScore?.[myId] ?? 0;
  const myGuess = lockedIn[myId] || [];
  const leaderboard = [...(state.players || [])].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
  );
  const otherGuessers = [...guessers]
    .filter((p) => p.id !== myId)
    .sort(
      (a, b) =>
        (result.roundScore?.[b.id] ?? 0) - (result.roundScore?.[a.id] ?? 0) ||
        a.name.localeCompare(b.name)
    );

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />

      <div className="mb-4 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-faint">
          {t("reveal.round", { round: state.round })}
        </p>
      </div>

      <div className="paper mb-4 rounded-2xl p-3">
        <p className="mb-1 flex items-center gap-1.5 text-sm font-bold text-accent">
          <Eye className="h-4 w-4" /> {t("reveal.answer", { name: rankerName })}
        </p>
        <p className="mb-2 text-xs text-muted">{state.prompt}</p>
        <ul className="flex flex-col gap-1.5">
          {answer.map((id, i) => (
            <motion.li
              key={`answer-${i}-${id}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
              className="paper rounded-xl px-3 py-1.5"
              style={{ "--paper": tones[id] }}
            >
              <CardFace card={cardById[id]} rank={i + 1} compact onZoom={setEnlarged} tone="var(--color-surface)" />
            </motion.li>
          ))}
        </ul>
      </div>

      {me && (
        <div className="mb-4 rounded-2xl bg-surface-muted p-3 ring-1 ring-accent-strong">
          <p className="mb-2 text-sm font-bold text-primary">{t("reveal.yours")}</p>
          <div className="mb-2 flex items-center gap-2">
            <Avatar name={me.name} id={me.id} size="sm" />
            <span className="flex-1 truncate font-semibold text-primary">
              {me.name}
              <span className="text-faint"> {t("reveal.you")}</span>
            </span>
            <span className="rounded-full bg-success-muted px-3 py-1 text-sm font-bold text-success ring-1 ring-success-muted">
              +{myRound}
            </span>
          </div>
          {myId === rankerId ? (
            <p className="text-sm text-muted">{t("reveal.youRanked")}</p>
          ) : (
            <div className="grid grid-cols-5 gap-1.5">
              {myGuess.map((id, i) => {
                const ok = answer[i] === id;
                const card = cardById[id];
                return (
                  <button
                    key={`me-${i}-${id}`}
                    type="button"
                    onClick={() => setEnlarged(card)}
                    style={{ backgroundColor: tones[id] }}
                    className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-lg ring-2 ${
                      ok ? "ring-success" : "ring-border opacity-70"
                    }`}
                  >
                    {card?.type === "image" ? (
                      <img src={resolveSrc(card.src)} alt="" className="h-full w-full object-cover" />
                    ) : card?.emoji ? (
                      <span className="text-2xl">{card.emoji}</span>
                    ) : (
                      <span className="line-clamp-3 px-1 text-center text-[11px] font-semibold leading-tight text-primary">
                        {card?.label}
                      </span>
                    )}
                    {ok && (
                      <span className="absolute bottom-0 right-0 rounded-tl bg-success p-0.5">
                        <Check className="h-3 w-3 text-on-dark" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="mb-4">
        <p className="mb-2 text-sm font-bold text-soft">{t("reveal.board")}</p>
        <ul className="flex flex-col gap-2">
          {leaderboard.map((p, i) => (
            <li
              key={p.id}
              style={{ "--paper": playerTones[p.id] }}
              className={`paper flex items-center gap-3 rounded-2xl px-4 py-3 ${
                p.id === myId ? "ring-2 ring-[var(--color-accent-text)]" : ""
              }`}
            >
              <span className="w-5 text-center text-sm font-black text-soft">{i + 1}</span>
              <Avatar name={p.name} id={p.id} size="sm" />
              <span className="flex-1 truncate font-semibold text-primary">
                {p.name}
                {p.id === myId && <span className="text-soft"> {t("reveal.you")}</span>}
                {p.id === rankerId && (
                  <span className="ml-1 inline-flex items-center gap-0.5 text-xs text-accent">
                    <Crown className="h-3 w-3" /> {t("reveal.ranked")}
                  </span>
                )}
              </span>
              <span className="text-xs font-semibold text-success">
                +{result.roundScore?.[p.id] ?? 0}
              </span>
              <span className="w-8 text-right text-lg font-black text-accent">{p.score}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-sm font-bold text-soft">{t("reveal.guesses")}</p>
        <div className="flex flex-col gap-2">
          {otherGuessers.map((p) => {
            const guess = lockedIn[p.id] || [];
            const pts = result.roundScore?.[p.id] ?? 0;
            const mine = p.id === myId;
            return (
              <div
                key={p.id}
                className={`rounded-2xl p-3 ring-1 ${
                  mine
                    ? "bg-surface-muted ring-accent-strong"
                    : "bg-surface ring-border"
                }`}
              >
                <div className="mb-2 flex items-center gap-2">
                  <Avatar name={p.name} id={p.id} size="sm" />
                  <span className="flex-1 truncate font-semibold text-primary">
                    {p.name}
                    {mine && <span className="text-faint"> {t("reveal.you")}</span>}
                  </span>
                  <span className="rounded-full bg-success-muted px-3 py-1 text-sm font-bold text-success ring-1 ring-success-muted">
                    +{pts} ({pts}/{answer.length})
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {guess.map((id, i) => {
                    const ok = answer[i] === id;
                    const card = cardById[id];
                    return (
                      <button
                        key={`${p.id}-${i}-${id}`}
                        type="button"
                        onClick={() => setEnlarged(card)}
                        style={{ backgroundColor: tones[id] }}
                        className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-lg ring-2 ${
                          ok ? "ring-success" : "ring-border opacity-70"
                        }`}
                      >
                        {card?.type === "image" ? (
                          <img
                            src={resolveSrc(card.src)}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : card?.emoji ? (
                          <span className="text-2xl">{card.emoji}</span>
                        ) : (
                          <span className="line-clamp-3 px-1 text-center text-[11px] font-semibold leading-tight text-primary">
                            {card?.label}
                          </span>
                        )}
                        {ok && (
                          <span className="absolute bottom-0 right-0 rounded-tl bg-success p-0.5">
                            <Check className="h-3 w-3 text-on-dark" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {guessers.length === 0 && (
            <p className="rounded-2xl bg-surface px-4 py-4 text-center text-sm text-faint ring-1 ring-border">
              {t("reveal.noGuessers")}
            </p>
          )}
        </div>
      </div>

      {isHost ? (
        <div className="mt-5 flex flex-col gap-3">
          <Button onClick={nextRound}>
            <ArrowRight className="h-5 w-5" /> {t("reveal.next")}
          </Button>
          <Button variant="secondary" onClick={endGame}>
            <Flag className="h-5 w-5" /> {t("reveal.end")}
          </Button>
        </div>
      ) : (
        <p className="mt-5 text-center text-sm text-muted">{t("reveal.waitHost")}</p>
      )}
    </Screen>
  );
}
