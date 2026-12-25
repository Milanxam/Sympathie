import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Crown, Eye, FastForward, Flag, Megaphone, Star } from "lucide-react";
import { Screen, Brand, Button, Avatar, Lightbox, SafeImage, useCardTones, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { resolveSrc } from "../net.js";
import { seatedRanking } from "../ranking.js";
import PersonalReveal from "./PersonalReveal.jsx";

const INTRO_MS = 2400;
const ANSWER_MS = 2000;
const ANSWER_LAST_MS = 2600;
const BOARD_MS = 3200;
const MINE_MS = 2400;
const GUESS_MS = 1900;
const PERFECT_MS = 3400;
const WINNER_MS = 3000;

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

function Thumb({ card, tone, ok, delay, onZoom }) {
  return (
    <button
      type="button"
      onClick={() => onZoom(card)}
      aria-label={card?.label || undefined}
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
export default function Reveal(props) {
  if (props.state?.mode === "personal") return <PersonalReveal {...props} />;
  return <ClassicReveal {...props} />;
}

function ClassicReveal({
  state,
  myId,
  rankerId,
  nextRound,
  endGame,
  isHost,
  callOut,
  resolveCallout,
  onResultsFinished,
}) {
  const { t } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const callouts = state.callouts || [];
  const nameOf = (id) => (state.players || []).find((p) => p.id === id)?.name || "?";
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

  // A pick nobody guessed at its position is the one worth asking about, so
  // its megaphone nudges.
  const isSurprising = (i) =>
    g >= 2 && guessers.every((p) => (lockedIn[p.id] || [])[i] !== answer[i]);

  const cardText = (id) => {
    const c = cardById[id];
    return c?.label || (c?.type === "image" ? t("reveal.aPhoto") : c?.emoji) || "?";
  };

  const seenCallouts = useRef(new Set(callouts.map((c) => c.id)));
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    const fresh = callouts.filter((c) => !seenCallouts.current.has(c.id));
    if (!fresh.length) return undefined;
    fresh.forEach((c) => seenCallouts.current.add(c.id));
    if (myId === rankerId) {
      navigator.vibrate?.(120);
      return undefined;
    }
    const added = fresh.map((c) => ({
      id: c.id,
      text: t("reveal.calledOut", { name: nameOf(c.by), card: cardText(c.cardId), ranker: rankerName }),
    }));
    setToasts((prev) => [...prev, ...added]);
    setTimeout(
      () => setToasts((prev) => prev.filter((x) => !added.some((a) => a.id === x.id))),
      6000
    );
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callouts.length]);

  const pending = callouts.filter((c) => !c.done);
  const prompt = myId === rankerId ? pending[0] : null;

  // Beats: 0 intro, 1..n one card each, the overall ranking, my result, then one
  // per guesser, then the winner, then done.
  const boardAt = n + 1;
  const mineAt = n + 2;
  const guessFrom = n + 3;
  const winnerAt = n + g + 3;
  const total = winnerAt + 1;
  const [step, setStep] = useState(0);
  const done = step >= total;
  const finishedRef = useRef(onResultsFinished);
  finishedRef.current = onResultsFinished;

  useEffect(() => {
    // Drumroll is step 0. The round's results are finished only when the show
    // has played through, or the player skipped to the end.
    if (done) finishedRef.current?.();
  }, [done]);

  useEffect(() => {
    if (step >= total) return undefined;
    let ms;
    if (step === 0) ms = INTRO_MS;
    else if (step < n) ms = ANSWER_MS;
    else if (step === n) ms = ANSWER_LAST_MS;
    else if (step === boardAt) ms = BOARD_MS;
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
  const boardShown = done || step >= boardAt;
  const mineShown = done || step >= mineAt;
  const guessersShown = done ? g : Math.max(0, Math.min(step - guessFrom + 1, g));
  const winnerShown = done || step >= winnerAt;
  const leaderboard = seatedRanking(state.players);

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
                  pos: answer.indexOf(prompt.cardId) + 1,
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
        {answerShown > 0 && (
          <p className="mb-2 flex items-start gap-1 text-[11px] leading-snug text-faint">
            <Megaphone className="mt-px h-3 w-3 shrink-0" />
            {myId === rankerId ? t("reveal.calloutHintRanker") : t("reveal.calloutHint")}
          </p>
        )}
        {step === 0 && !done && (
          <p className="anim-pulse mb-2 text-center text-lg font-black text-primary">
            {t("reveal.drumroll")}
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {answer.map((id, i) => {
            // Hide unrevealed slots entirely — no "?" placeholders.
            if (i >= answerShown) return null;
            const card = cardById[id];
            if (!card) return null;
            const photo = card.type === "image";
            const calls = callouts.filter((c) => c.cardId === id);
            const mineCalled = calls.some((c) => c.by === myId);
            const surprising = isSurprising(i);
            const canCall = me && myId !== rankerId;
            return (
              <li
                key={`answer-${i}-${id}`}
                className={`anim-flip min-w-0 rounded-xl px-3 py-1.5 ring-1 ring-border ${
                  calls.some((c) => !c.done) ? "callout-ring" : ""
                }`}
                style={{ backgroundColor: tones[id] }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEnlarged(card)}
                    className={`flex shrink-0 cursor-zoom-in items-center justify-center overflow-hidden rounded-lg ${
                      photo ? "h-16 w-16" : "h-10 w-10"
                    }`}
                  >
                    <Face card={card} />
                  </button>
                  {card.label ? (
                    <span className="min-w-0 flex-1 break-words text-base font-semibold leading-tight text-primary">
                      {card.label}
                    </span>
                  ) : (
                    <span className="flex-1" />
                  )}
                  {canCall && (
                    <button
                      type="button"
                      disabled={mineCalled}
                      onClick={() => callOut(id)}
                      aria-label={t("reveal.callOut")}
                      title={t("reveal.callOut")}
                      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-1 ring-border transition active:scale-90 ${
                        mineCalled
                          ? "bg-[var(--color-danger)] text-on-dark"
                          : "bg-surface text-primary"
                      } ${surprising && !mineCalled ? "anim-nudge" : ""}`}
                    >
                      <Megaphone className="h-4 w-4" />
                    </button>
                  )}
                  {!canCall && calls.length > 0 && (
                    <span className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-surface px-2.5 text-xs font-black text-primary ring-1 ring-border">
                      <Megaphone className="h-3.5 w-3.5" /> {calls.length}
                    </span>
                  )}
                </div>
                {calls.length > 0 && (
                  <p className="mt-1 break-words pl-10 text-xs font-semibold text-primary">
                    {t("reveal.calledBy", { names: calls.map((c) => nameOf(c.by)).join(", ") })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {boardShown && (
        <div className="anim-slide mb-4" style={done ? { animation: "none" } : undefined}>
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
      )}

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
          className="anim-pop paper mb-4 flex flex-col items-center gap-1 rounded-2xl px-4 py-4 text-center"
          style={{ "--paper": playerTones[winners[0].id], ...(done ? { animation: "none" } : {}) }}
        >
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
