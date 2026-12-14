import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Crown, Eye, FastForward, Flag, Star, Trophy } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";

const INTRO_MS = 2400;
const ANSWER_MS = 2000;
const ANSWER_LAST_MS = 2600;
const MINE_MS = 2400;
const GUESS_MS = 1900;
const PERFECT_MS = 3400;
const WINNER_MS = 3000;

function Face({ card, size = "text-2xl" }) {
  if (card?.type === "image") {
    return <img src={resolveSrc(card.src)} alt="" className="h-full w-full object-cover" />;
  }
  if (card?.emoji) return <span className={size}>{card.emoji}</span>;
  return (
    <span className="line-clamp-3 break-words px-1 text-center text-[11px] font-semibold leading-tight text-primary [overflow-wrap:anywhere]">
      {card?.label}
    </span>
  );
}

function Thumb({ card, tone, ok, delay, onZoom }) {
  return (
    <button
      type="button"
      onClick={() => onZoom(card)}
      style={{ backgroundColor: tone, animationDelay: `${delay}ms` }}
      className={`anim-pop relative flex aspect-square min-w-0 items-center justify-center overflow-hidden rounded-lg ring-2 ${
        ok ? "ring-success" : "ring-border opacity-70"
      }`}
    >
      <Face card={card} />
      {ok && (
        <span className="absolute bottom-0 right-0 rounded-tl bg-success p-0.5">
          <Check className="h-3 w-3 text-on-dark" />
        </span>
      )}
    </button>
  );
}

function PerfectBadge({ label }) {
  return (
    <span className="anim-pop inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f3d77a] px-2.5 py-1 text-xs font-black uppercase tracking-wide text-[#4a3606] ring-1 ring-[#c9961a]">
      <Star className="h-3.5 w-3.5 fill-current" /> {label}
    </span>
  );
}

// Reveal plays a short show, one beat at a time:
//   drumroll -> the chooser's order, card 1, then 2, then 3 ... ->
//   your own result -> every guesser, best at the top -> the round's best guesser.
// All numbers come from the server `result`. The show is driven by plain timers
// and CSS animations, so the results can never stay hidden, and Skip jumps
// straight to them.
export default function Reveal({ state, myId, rankerId, nextRound, endGame, isHost }) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const result = state.result || { answer: [], roundScore: {} };
  const answer = result.answer || [];
  const n = answer.length;
  const lockedIn = state.lockedIn || {};

  const cardById = useMemo(() => {
    const m = {};
    (state.cards || []).forEach((c) => {
      m[c.id] = c;
    });
    return m;
  }, [state.cards]);

  const tones = useCardTones(state.cards);
  const playerTones = usePlayerTones();
  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");
  const roundScore = result.roundScore || {};

  const guessers = useMemo(
    () =>
      (state.players || [])
        .filter((p) => p.id !== rankerId)
        .sort(
          (a, b) =>
            (roundScore[b.id] ?? 0) - (roundScore[a.id] ?? 0) || a.name.localeCompare(b.name)
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.players, rankerId, result]
  );
  const g = guessers.length;
  const isPerfect = (id) => n > 0 && (roundScore[id] ?? 0) === n;
  const topScore = g ? roundScore[guessers[0].id] ?? 0 : 0;
  const winners = topScore > 0 ? guessers.filter((p) => (roundScore[p.id] ?? 0) === topScore) : [];

  const me = (state.players || []).find((p) => p.id === myId);
  const myRound = roundScore[myId] ?? 0;
  const myPerfect = myId !== rankerId && isPerfect(myId);
  const hasMine = Boolean(me);

  // Beats: 0 intro, 1..n one card each, n+1 my result, then one per guesser,
  // then the winner, then done.
  const mineAt = n + 1;
  const guessFrom = n + 2;
  const winnerAt = n + g + 2;
  const total = winnerAt + 1;
  const [step, setStep] = useState(0);
  const done = step >= total;

  useEffect(() => {
    if (step >= total) return undefined;
    let ms;
    if (step === 0) ms = INTRO_MS;
    else if (step < n) ms = ANSWER_MS;
    else if (step === n) ms = ANSWER_LAST_MS;
    else if (step === mineAt) ms = hasMine ? MINE_MS : 300;
    else if (step === winnerAt) ms = winners.length ? WINNER_MS : 300;
    else ms = isPerfect(guessers[step - guessFrom]?.id) ? PERFECT_MS : GUESS_MS;
    const id = setTimeout(() => setStep((s) => s + 1), ms);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, total]);

  useEffect(() => {
    function onHide() {
      if (document.visibilityState === "hidden") setStep(total);
    }
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [total]);

  const endRef = useRef(null);
  useEffect(() => {
    if (step > n && !done) endRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [step, n, done]);

  const answerShown = Math.min(step, n);
  const mineShown = done || step >= mineAt;
  const guessersShown = done ? g : Math.max(0, Math.min(step - guessFrom + 1, g));
  const winnerShown = done || step >= winnerAt;
  const leaderboard = [...(state.players || [])].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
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

      <div className="paper mb-4 min-w-0 rounded-2xl p-3">
        <p className="mb-1 flex items-center gap-1.5 text-sm font-bold text-accent">
          <Eye className="h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{t("reveal.answer", { name: rankerName })}</span>
        </p>
        <p className="mb-2 break-words text-xs text-muted">{state.prompt}</p>
        {step === 0 && !done && (
          <p className="anim-pulse mb-2 text-center text-lg font-black text-primary">
            {t("reveal.drumroll")}
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {answer.map((id, i) => {
            const shown = i < answerShown;
            const card = cardById[id];
            const photo = card?.type === "image";
            return (
              <li
                key={`answer-${i}-${id}`}
                className={`flex min-w-0 items-center gap-3 rounded-xl px-3 py-1.5 ring-1 ring-border ${
                  shown ? "anim-flip" : "bg-surface-muted"
                }`}
                style={shown ? { backgroundColor: tones[id] } : undefined}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">
                  {i + 1}
                </span>
                {shown ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEnlarged(card)}
                      className={`flex shrink-0 cursor-zoom-in items-center justify-center overflow-hidden rounded-lg ${
                        photo ? "h-16 w-16" : "h-10 w-10"
                      }`}
                    >
                      <Face card={card} size="text-3xl" />
                    </button>
                    {card?.label && (
                      <span className="min-w-0 flex-1 break-words text-base font-semibold leading-tight text-primary">
                        {card.label}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="anim-pulse flex-1 text-center text-2xl font-black text-faint">?</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {mineShown && me && (
        <div
          className={`anim-slide mb-4 rounded-2xl p-3 ${
            myPerfect ? "perfect bg-surface" : "bg-surface-muted ring-1 ring-accent-strong"
          }`}
          style={done ? { animation: "none" } : undefined}
        >
          <p className="mb-2 text-sm font-bold text-primary">{t("reveal.yours")}</p>
          <div className="flex items-center gap-2">
            <Avatar name={me.name} id={me.id} size="sm" />
            <span className="min-w-0 flex-1 truncate font-semibold text-primary">
              {me.name}
              <span className="text-faint"> {t("reveal.you")}</span>
            </span>
            {myPerfect && <PerfectBadge label={t("reveal.perfect")} />}
            <span className="anim-pop shrink-0 rounded-full bg-success-muted px-3 py-1 text-sm font-bold text-success ring-1 ring-success-muted">
              +{myRound}
            </span>
          </div>
          <p className="mt-2 text-sm text-muted">
            {myId === rankerId
              ? t("reveal.youRanked")
              : myPerfect
                ? t("reveal.perfectNote")
                : t("reveal.rightOf", { n: myRound, total: n })}
          </p>
        </div>
      )}

      {guessersShown > 0 && <p className="mb-2 text-sm font-bold text-soft">{t("reveal.guesses")}</p>}
      <div className="mb-4 flex min-w-0 flex-col gap-2">
        {guessers.slice(0, guessersShown).map((p, idx) => {
          const guess = lockedIn[p.id] || [];
          const pts = roundScore[p.id] ?? 0;
          const mine = p.id === myId;
          const perfect = isPerfect(p.id);
          return (
            <div
              key={p.id}
              className={`anim-slide min-w-0 rounded-2xl p-3 ring-1 ${
                perfect
                  ? "perfect bg-surface"
                  : mine
                    ? "bg-surface-muted ring-accent-strong"
                    : "bg-surface ring-border"
              }`}
              style={done ? { animation: "none" } : undefined}
            >
              <div className="mb-2 flex min-w-0 items-center gap-2">
                <span className="w-5 shrink-0 text-center text-sm font-black text-soft">{idx + 1}</span>
                <Avatar name={p.name} id={p.id} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                  {p.name}
                  {mine && <span className="text-faint"> {t("reveal.you")}</span>}
                </span>
                {perfect && <PerfectBadge label={t("reveal.perfect")} />}
                <span
                  className="anim-pop shrink-0 rounded-full bg-success-muted px-3 py-1 text-sm font-bold text-success ring-1 ring-success-muted"
                  style={{ animationDelay: done ? "0ms" : "900ms" }}
                >
                  +{pts} ({pts}/{n})
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {guess.map((id, i) => (
                  <Thumb
                    key={`${p.id}-${i}-${id}`}
                    card={cardById[id]}
                    tone={tones[id]}
                    ok={answer[i] === id}
                    delay={done ? 0 : 150 + i * 140}
                    onZoom={setEnlarged}
                  />
                ))}
              </div>
            </div>
          );
        })}
        {g === 0 && step > n && (
          <p className="rounded-2xl bg-surface px-4 py-4 text-center text-sm text-faint ring-1 ring-border">
            {t("reveal.noGuessers")}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {winnerShown && winners.length > 0 && (
        <div
          className="anim-pop perfect mb-4 flex flex-col items-center gap-1 rounded-2xl bg-surface px-4 py-4 text-center"
          style={done ? { animation: "none" } : undefined}
        >
          <Trophy className="h-8 w-8 text-[#a87a0c]" />
          <p className="text-xs font-bold uppercase tracking-widest text-soft">{t("reveal.bestGuesser")}</p>
          <p className="text-xl font-black text-primary">{winners.map((p) => p.name).join(" · ")}</p>
          <p className="text-sm text-muted">
            {t("reveal.bestScore", { n: topScore, total: n })}
          </p>
        </div>
      )}

      {!done && (
        <div className="sticky bottom-3 z-10 mt-auto flex justify-center pb-2">
          <button
            type="button"
            onClick={() => setStep(total)}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-4 py-2 text-sm font-bold text-soft shadow-sm ring-1 ring-border"
          >
            <FastForward className="h-4 w-4" /> {t("reveal.skip")}
          </button>
        </div>
      )}

      {done && (
        <div className="anim-slide">
          <div className="mb-4">
            <p className="mb-2 text-sm font-bold text-soft">{t("reveal.board")}</p>
            <ul className="flex flex-col gap-2">
              {leaderboard.map((p, i) => (
                <li
                  key={p.id}
                  style={{ "--paper": playerTones[p.id] }}
                  className={`paper flex min-w-0 items-center gap-3 rounded-2xl px-4 py-3 ${
                    p.id === myId ? "ring-2 ring-[var(--color-accent-text)]" : ""
                  }`}
                >
                  <span className="w-5 shrink-0 text-center text-sm font-black text-soft">{i + 1}</span>
                  <Avatar name={p.name} id={p.id} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                    {p.name}
                    {p.id === myId && <span className="text-soft"> {t("reveal.you")}</span>}
                    {p.id === rankerId && (
                      <span className="ml-1 inline-flex items-center gap-0.5 text-xs text-accent">
                        <Crown className="h-3 w-3" /> {t("reveal.ranked")}
                      </span>
                    )}
                  </span>
                  {p.id !== rankerId && isPerfect(p.id) && (
                    <Star className="h-4 w-4 shrink-0 fill-[#d9a520] text-[#a87a0c]" aria-label={t("reveal.perfect")} />
                  )}
                  <span className="shrink-0 text-xs font-semibold text-success">
                    +{roundScore[p.id] ?? 0}
                  </span>
                  <span className="w-8 shrink-0 text-right text-lg font-black text-accent">{p.score}</span>
                </li>
              ))}
            </ul>
          </div>

          {isHost ? (
            <div className="mt-5 flex flex-col gap-3 pb-4">
              <Button onClick={nextRound}>
                <ArrowRight className="h-5 w-5" /> {t("reveal.next")}
              </Button>
              <Button variant="secondary" onClick={endGame}>
                <Flag className="h-5 w-5" /> {t("reveal.end")}
              </Button>
            </div>
          ) : (
            <p className="mt-5 pb-4 text-center text-sm text-muted">{t("reveal.waitHost")}</p>
          )}
        </div>
      )}
    </Screen>
  );
}
