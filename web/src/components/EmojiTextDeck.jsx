import { useState } from "react";
import { scenarioDeckPresets, newId, suggestEmoji } from "../decks.js";
import { swatches } from "../theme.js";
import { useI18n } from "../i18n.js";

const fieldClass =
  "w-full rounded-xl bg-surface px-3 py-3 text-center text-sm font-semibold text-primary outline-none ring-1 ring-border placeholder:text-center placeholder:font-normal placeholder:text-[color-mix(in_srgb,var(--color-text-faint)_55%,var(--color-bg))]";

const addButtonClass =
  "min-h-11 shrink-0 rounded-xl bg-surface px-4 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-40";

const chipClass = "bg-surface-muted text-primary ring-1 ring-border";

// Scenario presets plus a builder for cards that are an emoji, a word, or both.
export default function EmojiTextDeck({ onAddPreset, onCreate, disabled, usedNames }) {
  const { t, lang } = useI18n();
  const scenarios = scenarioDeckPresets(lang);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [cards, setCards] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState("");

  function addCard(event) {
    event?.preventDefault();
    const label = text.trim();
    if (!label) return;
    setCards((prev) => [...prev, { id: newId("c"), type: "emoji", emoji: suggestEmoji(label), label }]);
    setText("");
  }

  function startEdit(card) {
    setEditingId(card.id);
    setDraft(card.label);
  }

  function saveEdit(event) {
    event?.preventDefault();
    const label = draft.trim();
    if (!editingId || !label) return;
    setCards((prev) => prev.map((card) => (card.id === editingId ? { ...card, label, emoji: suggestEmoji(label) } : card)));
    setEditingId(null);
    setDraft("");
  }

  function create(event) {
    event?.preventDefault();
    const deckName = name.trim();
    if (!deckName || cards.length === 0 || disabled) return;
    onCreate({
      id: newId("deck"),
      name: deckName.slice(0, 40),
      prompt: "",
      cards,
    });
    setName("");
    setCards([]);
    setEditingId(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-2 text-center text-sm font-bold text-primary">{t("deck.scenarios")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {scenarios.map((preset, index) => {
            const added = usedNames?.has(preset.name);
            const tone = swatches[index % swatches.length];
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  if (!added) onAddPreset(preset);
                }}
                disabled={disabled}
                style={{ backgroundColor: tone }}
                aria-pressed={added}
                className={`inline-flex items-center rounded-full px-3 py-2 text-sm font-bold text-primary ring-1 ring-border disabled:opacity-40 ${
                  added ? "opacity-55" : ""
                }`}
              >
                <span className="mr-1.5" aria-hidden>
                  {preset.icon}
                </span>
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={addCard}
        className="flex flex-col gap-3 rounded-xl bg-surface p-3 ring-1 ring-border"
      >
        <p className="text-center text-sm font-bold text-primary">{t("deck.customHint")}</p>
        <label className="block">
          <span className="mb-1.5 block text-center text-sm font-bold text-primary">
            {t("deck.customName")}
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder={t("deck.customNamePlaceholder")}
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-center text-sm font-bold text-primary">
            {t("deck.customText")}
          </span>
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={40}
              placeholder={t("deck.customTextPlaceholder")}
              className={`${fieldClass} min-w-0 flex-1`}
            />
            <button type="submit" disabled={disabled || !text.trim()} className={addButtonClass}>
              {t("deck.customAddCard")}
            </button>
          </div>
        </label>
      </form>

      {cards.length > 0 && (
        <ul className="flex flex-col gap-2">
          {cards.map((card) => (
            <li key={card.id} className={`rounded-xl px-3 py-2 ${chipClass}`}>
              {editingId === card.id ? (
                <form onSubmit={saveEdit} className="flex gap-2">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={40}
                    className={`${fieldClass} min-w-0 flex-1`}
                  />
                  <button type="submit" disabled={!draft.trim()} className={addButtonClass}>
                    {t("deck.customAddCard")}
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xl">{card.emoji}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-primary">
                    {card.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEdit(card)}
                    className="rounded-lg px-2 py-1 text-sm font-bold text-soft"
                  >
                    {t("deck.edit")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCards((prev) => prev.filter((c) => c.id !== card.id))}
                    className="text-sm font-bold text-soft"
                  >
                    {t("account.delete")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={create}
        disabled={disabled || !name.trim() || cards.length < 5}
        className="min-h-11 rounded-xl bg-surface py-2 text-sm font-bold text-primary ring-1 ring-border disabled:text-muted"
      >
        {t("deck.customCreate", { count: cards.length })}
      </button>
      {cards.length > 0 && cards.length < 5 && (
        <p className="text-center text-xs text-muted">{t("deck.needFive")}</p>
      )}
    </div>
  );
}
