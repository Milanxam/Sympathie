import { useMemo, useState } from "react";
import { Dices, Eye, Play, Shuffle } from "lucide-react";
import { Screen, Brand, Button, CardFace, Lightbox, inputClass, useCardTones } from "../components/ui.jsx";
import { builtinLibrary, deckIcon, drawCards, promptForDeck, randomPrompt } from "../decks.js";
import { useI18n } from "../i18n.js";

// PromptScreen is the ranker's round setup. The deck library comes from the
// server (built by the host in the lobby); the ranker picks the active deck by
// default but can change the deck, reshuffle the 5 drawn cards, and edit the
// prompt for their turn. Non-rankers see a waiting state.
export default function PromptScreen({ state, isRanker, rankerId, startRound }) {
  const { t, lang } = useI18n();
  const [enlarged, setEnlarged] = useState(null);
  const available = useMemo(() => {
    const lib = state.decks && state.decks.length ? state.decks : builtinLibrary(lang);
    return lib.filter((d) => (d.cards?.length || 0) >= 5);
  }, [state.decks, lang]);

  const [deckId, setDeckId] = useState(() => {
    const a = state.activeDeckId;
    if (a && available.some((d) => d.id === a)) return a;
    return available[0]?.id || "";
  });

  const selectedDeck = available.find((d) => d.id === deckId) || available[0];

  const [cards, setCards] = useState(() => drawCards(selectedDeck, 5));
  const [prompt, setPrompt] = useState(() => promptForDeck(selectedDeck, lang));

  const tones = useCardTones(cards);

  const rankerName =
    (state.players || []).find((p) => p.id === rankerId)?.name || t("prompt.someone");

  if (!isRanker) {
    return (
      <Screen>
        <div className="mb-6">
          <Brand small />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <div className="text-6xl">🃏</div>
          <h2 className="text-2xl font-bold text-primary">{t("prompt.waitTitle")}</h2>
          <p className="max-w-xs text-muted">
            {t("prompt.waitBody", { name: rankerName, round: state.round })}
          </p>
        </div>
      </Screen>
    );
  }

  function selectDeck(id) {
    const deck = available.find((d) => d.id === id);
    if (!deck) return;
    setDeckId(id);
    setCards(drawCards(deck, 5));
    if (!prompt.trim()) setPrompt(promptForDeck(deck, lang));
  }

  function reshuffle() {
    setCards(drawCards(selectedDeck, 5));
  }

  const ready = prompt.trim().length > 0 && cards.length === 5;

  function start() {
    if (!ready) return;
    startRound(prompt.trim(), cards);
  }

  return (
    <Screen>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />

      <div className="mb-4">
        <Brand small />
        <p className="mt-2 flex items-center justify-center gap-1.5 text-sm font-semibold uppercase tracking-widest text-accent">
          <Eye className="h-4 w-4" /> {t("prompt.youRank", { round: state.round })}
        </p>
        <p className="mt-1 text-center text-xs text-faint">{t("prompt.youHint")}</p>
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
        onClick={() => setPrompt((current) => randomPrompt(lang, current))}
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
              onClick={() => selectDeck(d.id)}
              className={`rounded-full px-4 py-2 text-sm font-bold ring-1 transition ${
                d.id === deckId
                  ? "bg-accent text-on-accent ring-[var(--color-accent-text)]"
                  : "bg-surface-muted text-soft ring-border"
              }`}
            >
              <span aria-hidden>{deckIcon(d)}</span> {d.name}
            </button>
          ))}
        </div>
      </div>

      <div className="paper rounded-2xl p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-muted">{t("prompt.cards")}</span>
          <button
            onClick={reshuffle}
            className="flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-soft ring-1 ring-border"
          >
            <Shuffle className="h-3.5 w-3.5" /> {t("prompt.shuffle")}
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {cards.map((card) => (
            <li
              key={card.id}
              className="paper rounded-xl px-3 py-2"
              style={{ "--paper": tones[card.id] }}
            >
              <CardFace card={card} compact onZoom={setEnlarged} />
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
