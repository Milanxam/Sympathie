import { useMemo, useState } from "react";
import { Dices, Eye, Play, Shuffle } from "lucide-react";
import { Screen, Brand, Button, CardFace, Lightbox, inputClass, useCardTones } from "../components/ui.jsx";
import {
  CLASSIC_RANK_DEFAULT,
  CLASSIC_RANK_MAX,
  CLASSIC_RANK_MIN,
  MAX_DECK_REROLLS,
  builtinLibrary,
  createDeckDealer,
  deckIcon,
  deckPlayable,
  isPeopleDeck,
  promptForDeck,
  randomPrompt,
} from "../decks.js";
import { useI18n } from "../i18n.js";

function CardDice() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <rect
        x="1.6"
        y="1.6"
        width="12.8"
        height="12.8"
        rx="2.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <circle cx="5.2" cy="5.2" r="0.85" fill="currentColor" />
      <circle cx="8" cy="8" r="0.85" fill="currentColor" />
      <circle cx="10.8" cy="10.8" r="0.85" fill="currentColor" />
    </svg>
  );
}

function openDeck(deck, count = CLASSIC_RANK_DEFAULT) {
  const dealer = createDeckDealer(deck, count);
  return {
    dealer,
    cards: dealer.deal(),
    rerollsUsed: 0,
    rerolled: {},
  };
}

// PromptScreen is the ranker's round setup. The deck library comes from the
// server (built by the host in the lobby); the ranker picks the active deck by
// default but can change the deck, reshuffle the 5 drawn cards, and edit the
// prompt for their turn. Non-rankers see a waiting state.
export default function PromptScreen({ state, isRanker, rankerId, startRound }) {
  const { t, lang } = useI18n();
  const personal = state.mode === "personal";
  const canSetup = isRanker;
  const [enlarged, setEnlarged] = useState(null);
  const available = useMemo(() => {
    const lib = state.decks && state.decks.length ? state.decks : builtinLibrary(lang);
    return lib.filter((d) => deckPlayable(d));
  }, [state.decks, lang]);

  const [deckId, setDeckId] = useState(() => {
    const a = state.activeDeckId;
    if (a && available.some((d) => d.id === a)) return a;
    return available[0]?.id || "";
  });

  const selectedDeck = available.find((d) => d.id === deckId) || available[0];

  const [rankCount, setRankCount] = useState(CLASSIC_RANK_DEFAULT);
  const [session, setSession] = useState(() => openDeck(selectedDeck, CLASSIC_RANK_DEFAULT));
  const [prompt, setPrompt] = useState(() => promptForDeck(selectedDeck, lang));
  const cards = session.cards;
  const rerollsLeft = Math.max(0, MAX_DECK_REROLLS - session.rerollsUsed);
  const canReplace = session.dealer.canReplace(cards);

  const tones = useCardTones(cards);

  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");

  if (!canSetup) {
    return (
      <Screen>
        <div className="mb-6">
          <Brand small />
        </div>
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 px-1 text-center">
          <div className="text-6xl" aria-hidden="true">🃏</div>
          <h2 className="w-full max-w-sm break-words text-balance text-xl font-bold leading-snug text-primary [overflow-wrap:anywhere] sm:text-2xl">
            {personal
              ? t("prompt.personalWaitTitle", { name: rankerName })
              : t("prompt.waitTitle", { name: rankerName })}
          </h2>
          <p className="max-w-sm text-muted">
            {personal
              ? t("prompt.personalWait", { round: state.round })
              : t("prompt.waitBody", { round: state.round })}
          </p>
        </div>
      </Screen>
    );
  }

  function selectDeck(id) {
    const deck = available.find((d) => d.id === id);
    if (!deck || id === deckId) return;
    setDeckId(id);
    setSession(openDeck(deck, rankCount));
    setPrompt(promptForDeck(deck, lang));
  }

  function reshuffle() {
    if (rerollsLeft <= 0) return;
    setSession((current) => ({
      ...current,
      cards: current.dealer.deal(current.cards.map((card) => card.id)),
      rerollsUsed: current.rerollsUsed + 1,
      rerolled: {},
    }));
  }

  function rerollCard(index) {
    setSession((current) => {
      if (current.rerolled[index] || !current.dealer.canReplace(current.cards)) return current;
      return {
        ...current,
        cards: current.dealer.replace(current.cards, index),
        rerolled: { ...current.rerolled, [index]: true },
      };
    });
  }

  function chooseCount(next) {
    const n = Math.min(CLASSIC_RANK_MAX, Math.max(CLASSIC_RANK_MIN, next));
    setRankCount(n);
    setSession(openDeck(selectedDeck, n));
  }

  const ready = prompt.trim().length > 0 && cards.length >= 2;

  function start() {
    if (!ready) return;
    startRound(prompt.trim(), cards, selectedDeck?.id || "");
  }

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />

      <div className="mb-4">
        <Brand small />
        <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
          <Eye className="h-3.5 w-3.5" /> {personal ? t("prompt.personalTitle", { round: state.round }) : t("prompt.youRank", { round: state.round })}
        </p>
        <p className="mt-1 text-center text-2xl font-black leading-tight text-primary">
          {personal ? t("rank.personalNow") : t("rank.youNow")}
        </p>
        <p className="mt-1 text-center text-sm text-soft">{personal ? t("prompt.personalHint") : t("prompt.youHint")}</p>
      </div>

      <label className="mb-4 block">
        <span className="mb-1 block text-sm font-semibold text-soft">{t("prompt.label")}</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          placeholder={t("prompt.placeholder")}
          className={`${inputClass} resize-none`}
        />
      </label>
      <button
        type="button"
        onClick={() => setPrompt((current) => randomPrompt(lang, current, selectedDeck))}
        className="-mt-2 mb-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-muted px-4 py-2.5 text-sm font-bold text-primary ring-1 ring-border transition active:scale-95"
      >
        <Dices className="h-5 w-5" /> {t("prompt.random")}
      </button>

      <div className="mb-3">
        <p className="mb-2 text-sm font-semibold text-soft">{t("prompt.deck")}</p>
        <div className="flex flex-wrap gap-2">
          {available.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={d.id === deckId}
              onClick={() => selectDeck(d.id)}
              className={`rounded-full px-4 py-2 text-sm font-bold ring-1 transition ${
                d.id === deckId
                  ? "bg-accent text-on-accent ring-[var(--color-accent-text)]"
                  : "bg-surface-muted text-soft ring-border"
              }`}
            >
              {deckIcon(d) ? <span aria-hidden>{deckIcon(d)} </span> : null}
              {d.name}
            </button>
          ))}
        </div>
      </div>

      <div className="paper rounded-2xl p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-muted">{t("prompt.cards")}</span>
          <div className="flex items-center gap-2">
            {!isPeopleDeck(selectedDeck) && (
              <div
                role="group"
                aria-label={t("prompt.count")}
                className="flex items-center rounded-full bg-surface-muted p-0.5 ring-1 ring-border"
              >
                {Array.from({ length: CLASSIC_RANK_MAX - CLASSIC_RANK_MIN + 1 }, (_, i) => CLASSIC_RANK_MIN + i).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={rankCount === n}
                    aria-label={t("prompt.countN", { n })}
                    onClick={() => chooseCount(n)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                      rankCount === n ? "bg-surface text-primary shadow-sm" : "text-muted"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              data-testid="deck-reshuffle"
              onClick={reshuffle}
              disabled={rerollsLeft <= 0}
              className="flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-soft ring-1 ring-border disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {t("prompt.shuffleLeft", { n: rerollsLeft, max: MAX_DECK_REROLLS })}
            </button>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {cards.map((card, index) => (
            <li
              key={card.id}
              data-card-id={card.id}
              className="paper flex items-center gap-2 rounded-xl px-3 py-2"
              style={{ "--paper": tones[card.id] }}
            >
              <div className="min-w-0 flex-1">
                <CardFace
                  card={card}
                  size={cards.length <= 2 ? "xl" : cards.length === 3 ? "lg" : "compact"}
                  onZoom={setEnlarged}
                />
              </div>
              {!session.rerolled[index] && canReplace && (
                <button
                  type="button"
                  data-testid="card-reroll"
                  aria-label={t("prompt.rerollCard", { label: card.label || "" })}
                  onClick={() => rerollCard(index)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center bg-transparent text-faint transition active:scale-95"
                >
                  <CardDice />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4">
        <Button onClick={start} disabled={!ready}>
          <Play className="h-5 w-5" /> {t("prompt.start")}
        </Button>
        {!ready && (
          <p className="mt-2 text-center text-xs text-faint">{t("prompt.needPrompt")}</p>
        )}
      </div>
    </Screen>
  );
}
