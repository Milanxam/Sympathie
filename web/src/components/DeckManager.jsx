import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  Check,
  Link2,
  Pencil,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { DECK_CARD_FREE, PEOPLE_DECK_ID, deckCardLimit, deckPlayable, emojiDeckPresets, isPeopleDeck, isPremadeDeck, newCardId, newId, peopleDeckFromPlayers, promptSuggestions, scenarioDeckPresets, scenarioIdForDeck } from "../decks.js";
import { assignTones, deckToneOrder, swatches } from "../theme.js";
import { useI18n } from "../i18n.js";
import { uploadImage, resolveSrc, importSearchedImage, searchBoard } from "../net.js";
import { useAuth } from "../auth.js";
import AccountBox from "./AccountBox.jsx";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";
import { Button, CardMedia, SafeImage, Spinner, useCardTones } from "./ui.jsx";
import EmojiTextDeck from "./EmojiTextDeck.jsx";
import PinterestBoard from "./PinterestBoard.jsx";
import PinterestPicker from "./PinterestPicker.jsx";

// DeckManager is the host's lobby deck library editor. It manages a working
// copy of the decks and calls onChange(decks, activeDeckId) after every change
// so the lobby can sync the library to the server.
export default function DeckManager({ decks, activeDeckId, players, onChange, onZoom }) {
  const { t, lang } = useI18n();
  const peopleOn = decks.some((d) => d.id === PEOPLE_DECK_ID);
  const { email, premium, saveDeck, listDecks, deleteDeck: deleteSavedDeck } = useAuth();
  const { openPremium } = usePremiumSheet();
  const cardLimit = deckCardLimit(premium);
  const { premiumEnabled } = useFeatures();
  const [saveNote, setSaveNote] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [premiumPreviewId, setPremiumPreviewId] = useState("");
  const premiumPreview =
    premiumEnabled && premiumPreviewId && !premium
      ? scenarioDeckPresets(lang).find((preset) => preset.id === premiumPreviewId && preset.premium) || null
      : null;
  const previewTones = useCardTones(premiumPreview?.cards);
  const [editingId, setEditingId] = useState(null);
  const [addOpen, setAddOpen] = useState(null);
  const [uploading, setUploading] = useState(null); // { done, total } | null
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const fileRef = useRef(null);
  const decksRef = useRef(decks);
  decksRef.current = decks;
  const deletedIdsRef = useRef(new Set());

  const editing = decks.find((d) => d.id === editingId);

  async function pullSavedDecks() {
    if (!email) return;
    try {
      const data = await listDecks();
      const known = new Set(decksRef.current.map((d) => d.id));
      const names = new Set(decksRef.current.map((d) => d.name));
      const copies = [];
      for (const deck of data.decks || []) {
        const key = deck.clientId || deck.id;
        if (deletedIdsRef.current.has(key) || deletedIdsRef.current.has(deck.id)) continue;
        if (!deck.name || known.has(key) || known.has(deck.id) || names.has(deck.name)) continue;
        known.add(key);
        names.add(deck.name);
        copies.push({
          id: key || newId("deck"),
          name: deck.name,
          prompt: deck.prompt || "",
          cards: (deck.cards || []).map((card) => ({ ...card, id: newId("c") })),
        });
      }
      if (!copies.length) return;
      const next = [...decksRef.current, ...copies];
      decksRef.current = next;
      commit(next);
    } catch {
      /* the decks already in this game stay as they are */
    }
  }

  useEffect(() => {
    pullSavedDecks();
    // Saved decks are folded into My decks once this account is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  useEffect(() => {
    if (!email) return undefined;
    const pending = decks.filter(
      (deck) =>
        deck?.name &&
        deck.cards?.length &&
        deck.id !== PEOPLE_DECK_ID &&
        !isPremadeDeck(deck) &&
        !deletedIdsRef.current.has(deck.id)
    );
    if (!pending.length) return undefined;
    const timer = setTimeout(() => {
      for (const deck of pending) {
        if (deletedIdsRef.current.has(deck.id)) continue;
        saveDeck({
          id: deck.id,
          name: deck.name,
          prompt: deck.prompt || "",
          presetId: deck.presetId || "",
          cards: deck.cards,
        })
          .then(() => setSaveNote(""))
          .catch((err) => {
            if (err.code === "deck_limit") setSaveNote(t(premiumEnabled ? "premium.deckLimit" : "account.deckLimit"));
            if (err.code === "deck_size") setSaveNote(t("deck.needPremium"));
          });
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [email, decks, saveDeck, premiumEnabled, t]);

  function commit(nextDecks, nextActive = activeDeckId) {
    let active = nextActive;
    if (!nextDecks.some((d) => d.id === active)) {
      active = nextDecks[0]?.id || "";
    }
    onChange(nextDecks, active);
  }

  function keepScroll(action, anchor) {
    const scroller = document.scrollingElement || document.documentElement;
    const top = scroller.scrollTop;
    const left = scroller.scrollLeft;
    const anchorY = anchor ? anchor.getBoundingClientRect().top : null;
    action();
    const started = performance.now();
    const restore = () => {
      if (anchor && anchor.isConnected && anchorY != null) {
        const delta = anchor.getBoundingClientRect().top - anchorY;
        if (Math.abs(delta) > 1) {
          scroller.scrollTop += delta;
          if (scroller !== document.documentElement && scroller !== document.body) {
            window.scrollBy(0, delta);
          }
        }
      } else {
        scroller.scrollTop = top;
        scroller.scrollLeft = left;
      }
      // A new deck lands above the picker, and some browsers also scroll a
      // clicked control into view. Hold the tapped chip still long enough to
      // add the next one.
      if (performance.now() - started < 280) requestAnimationFrame(restore);
    };
    requestAnimationFrame(restore);
  }

  function presetDeck(preset) {
    return decks.find(
      (deck) =>
        deck.id === preset.id ||
        deck.presetId === preset.id ||
        scenarioIdForDeck(deck) === preset.id ||
        deck.name === preset.name
    );
  }

  function addEmojiDeck(preset, anchor) {
    keepScroll(() => {
      const existing = presetDeck(preset);
      if (existing) {
        const next = decks.filter((deck) => deck.id !== existing.id);
        commit(next, activeDeckId === existing.id ? next[0]?.id || "" : activeDeckId);
        return;
      }
      const deck = {
        id: preset.id === "animals" ? "animals" : newId("deck"),
        presetId: preset.id,
        icon: preset.icon,
        name: preset.name,
        prompt: preset.prompt,
        cards: preset.cards.map((c) => ({ ...c, id: preset.id === "animals" ? c.id : newId("c") })),
      };
      commit([...decks, deck], decks.length === 0 ? deck.id : activeDeckId);
    }, anchor);
  }

  async function createDeckFromPhotos(files, name) {
    const list = Array.from(files || []);
    const deckName = (name || "").trim();
    if (list.length === 0 || !deckName) return false;
    const allowed = list.slice(0, cardLimit);
    if (allowed.length < list.length && !premium) openPremium();
    setUploadError("");
    setUploading({ done: 0, total: allowed.length });
    const cards = [];
    for (const file of allowed) {
      try {
        const url = await uploadImage(file);
        cards.push({ id: newCardId(), type: "image", src: url, label: "" });
      } catch {
        /* skip a failed image */
      }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    setUploading(null);
    if (cards.length === 0) {
      setUploadError(t("deck.uploadFailed"));
      return false;
    }
    if (cards.length < allowed.length) {
      setUploadError(t("deck.uploadPartial", { done: cards.length, total: allowed.length }));
    }
    const deck = {
      id: newId("deck"),
      name: deckName.slice(0, 40),
      prompt: "",
      cards,
    };
    const next = [...decksRef.current, deck];
    decksRef.current = next;
    commit(next, next.length === 1 ? deck.id : activeDeckId);
    setAddOpen(null);
    return true;
  }

  function takeCards(existing, incoming) {
    const room = Math.max(0, cardLimit - existing);
    if (incoming.length > room && !premium) openPremium();
    return incoming.slice(0, room);
  }

  async function addPinterestCards(targetId, items, query, nameOverride) {
    if (!items?.length) return;
    const current = targetId
      ? decksRef.current.find((d) => d.id === targetId)?.cards.length || 0
      : 0;
    const chosen = takeCards(current, items);
    if (!chosen.length) return;
    setUploading({ done: 0, total: chosen.length });
    const cards = [];
    for (const item of chosen) {
      try {
        const url = await importSearchedImage(item);
        cards.push({
          id: newCardId(),
          type: "image",
          src: url,
          label: "",
        });
      } catch {
        /* skip a failed image */
      }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    setUploading(null);
    if (cards.length === 0) throw new Error("import failed");
    if (targetId) {
      const latest = decksRef.current;
      const next = latest.map((d) =>
        d.id === targetId ? { ...d, cards: [...d.cards, ...cards] } : d
      );
      decksRef.current = next;
      commit(next);
      return;
    }
    const name = nameOverride
      ? nameOverride
      : query
        ? t("pin.deckName", { query: query.slice(0, 24) })
        : t("pin.title");
    const deck = { id: newId("deck"), name: name.slice(0, 40), prompt: "", cards };
    const next = [...decksRef.current, deck];
    decksRef.current = next;
    commit(next, next.length === 1 ? deck.id : activeDeckId);
    setAddOpen(null);
  }

  async function addBoardDeck(link, limit = 80) {
    const data = await searchBoard(link, limit);
    if (!data.items?.length) {
      const err = new Error("empty");
      err.code = "board_empty";
      throw err;
    }
    await addPinterestCards(null, data.items, "", data.name || "Pinterest");
  }

  function renameDeck(id, name) {
    commit(decks.map((d) => (d.id === id ? { ...d, name } : d)));
  }

  function requestDeleteDeck(deck) {
    if (!deck || isPeopleDeck(deck) || isPremadeDeck(deck)) return;
    setDeleteError("");
    setPendingDelete(deck);
  }

  async function purgeAccountDeck(deck) {
    const wipe = async () => {
      const data = await listDecks();
      const matches = (data.decks || []).filter(
        (saved) => saved.mine !== false && (saved.clientId === deck.id || saved.id === deck.id)
      );
      for (const saved of matches) {
        try {
          await deleteSavedDeck(saved.id);
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      }
      try {
        await deleteSavedDeck(deck.id);
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    };
    await wipe();
    // A save started just before delete can still land. Wipe again after it.
    for (let i = 0; i < 2; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await wipe();
    }
  }

  async function confirmDeleteDeck() {
    const deck = pendingDelete;
    if (!deck || isPeopleDeck(deck) || isPremadeDeck(deck)) {
      setPendingDelete(null);
      return;
    }
    setDeleteBusy(true);
    setDeleteError("");
    deletedIdsRef.current.add(deck.id);
    try {
      if (email) await purgeAccountDeck(deck);
    } catch {
      deletedIdsRef.current.delete(deck.id);
      setDeleteBusy(false);
      setDeleteError(t("deck.deleteFailed"));
      return;
    }
    const next = decksRef.current.filter((d) => d.id !== deck.id);
    decksRef.current = next;
    commit(next);
    if (editingId === deck.id) setEditingId(null);
    setPendingDelete(null);
    setDeleteBusy(false);
  }

  function removeCard(deckId, cardId) {
    commit(
      decks.map((d) =>
        d.id === deckId
          ? { ...d, cards: d.cards.filter((c) => c.id !== cardId) }
          : d
      )
    );
  }

  function setCardLabel(deckId, cardId, label) {
    commit(
      decks.map((d) =>
        d.id === deckId
          ? {
              ...d,
              cards: d.cards.map((c) => (c.id === cardId ? { ...c, label } : c)),
            }
          : d
      )
    );
  }

  function commitAddCard(deckId, card) {
    const latest = decksRef.current;
    const deck = latest.find((d) => d.id === deckId);
    if (!deck || deck.cards.length >= cardLimit) {
      if (!premium) openPremium();
      return;
    }
    const next = latest.map((d) =>
      d.id === deckId ? { ...d, cards: [...d.cards, card] } : d
    );
    decksRef.current = next;
    commit(next);
  }

  async function onFiles(deckId, fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const current = decksRef.current.find((d) => d.id === deckId)?.cards.length || 0;
    const allowed = takeCards(current, files);
    if (!allowed.length) return;
    setUploadError("");
    setUploading({ done: 0, total: allowed.length });
    let added = 0;
    for (const file of allowed) {
      try {
        const url = await uploadImage(file);
        commitAddCard(deckId, { id: newCardId(), type: "image", src: url, label: "" });
        added += 1;
      } catch {
        /* ignore a failed upload */
      }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    setUploading(null);
    if (added === 0) setUploadError(t("deck.uploadFailed"));
    else if (added < allowed.length) setUploadError(t("deck.uploadPartial", { done: added, total: allowed.length }));
  }

  if (editing) {
    const isPhoto =
      editing.cards.every((c) => c.type === "image") || editing.cards.length === 0;
    return (
      <div className="rounded-2xl bg-surface p-4 ring-1 ring-border">
        <button
          type="button"
          onClick={() => setEditingId(null)}
          className="mb-3 flex items-center gap-1 text-sm font-semibold text-soft"
        >
          <ArrowLeft className="h-4 w-4" /> {t("deck.done")}
        </button>
        <input
          value={editing.name}
          onChange={(e) => renameDeck(editing.id, e.target.value)}
          aria-label={t("deck.customName")}
          className="mb-3 w-full rounded-xl bg-surface-muted px-3 py-2 text-lg font-bold text-primary outline-none ring-1 ring-border focus:ring-2 focus:ring-[var(--color-accent)]"
        />

        {isPhoto && (
          <>
            <label className="mb-3 flex w-full min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent py-3 font-bold text-on-accent active:opacity-90">
              <Camera className="h-5 w-5" /> {t("deck.addPhotos")}
              <input
                ref={fileRef}
                type="file"
                accept="image/*,image/heic,image/heif,.heic,.heif"
                multiple
                className="sr-only"
                aria-label={t("deck.addPhotos")}
                onChange={(e) => {
                  onFiles(editing.id, e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {uploading && (
              <div className="mb-3 rounded-xl bg-surface-muted px-4 py-2.5 text-center text-sm font-semibold text-primary ring-1 ring-border">
                {t("deck.uploading", uploading)}
              </div>
            )}
            {uploadError && (
              <p role="alert" className="mb-3 text-center text-sm font-semibold text-[var(--color-danger)]">
                {uploadError}
              </p>
            )}
          </>
        )}

        <p className="mb-2 mt-3 text-xs font-semibold text-muted">
          {t("deck.cardCount", { count: editing.cards.length })}{" "}
          {!deckPlayable(editing) && (
            <span className="text-[var(--color-warning)]">{t("deck.needFiveInline")}</span>
          )}
        </p>
        {!premium && editing.presetId !== "countries" && editing.cards.length >= DECK_CARD_FREE && (
          <button
            type="button"
            onClick={openPremium}
            className="mb-3 min-h-11 w-full rounded-xl bg-surface px-3 text-sm font-bold text-primary ring-1 ring-border"
          >
            {t("deck.needPremium")}
          </button>
        )}
        <div className="grid grid-cols-3 gap-3">
          {editing.cards.map((c) => (
            <div key={c.id} className="relative">
              <button
                type="button"
                onClick={() => onZoom?.(c)}
                aria-label={t("a11y.enlarge", { label: c.label || t("reveal.aPhoto") })}
                className="emoji-clip flex aspect-square w-full touch-manipulation items-center justify-center overflow-hidden rounded-xl bg-surface-muted ring-1 ring-border"
              >
                {c.type === "image" ? (
                  <SafeImage
                    src={resolveSrc(c.src)}
                    alt={c.label || ""}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                  />
                ) : c.emoji ? (
                  <span className="emoji-tile emoji-tile-lg" aria-hidden>
                    {c.emoji}
                  </span>
                ) : (
                  <span className="line-clamp-3 px-1.5 text-center text-xs font-semibold leading-tight text-primary">
                    {c.label}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={t("account.delete")}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  removeCard(editing.id, c.id);
                }}
                className="absolute -right-1.5 -top-1.5 z-10 flex h-9 w-9 touch-manipulation items-center justify-center rounded-full bg-[var(--color-danger)] text-on-dark shadow-md ring-2 ring-surface"
              >
                <X className="h-4 w-4" />
              </button>
              {c.type === "image" && (
                <input
                  value={c.label || ""}
                  onChange={(e) => setCardLabel(editing.id, c.id, e.target.value)}
                  placeholder={t("deck.label")}
                  aria-label={t("deck.label")}
                  className="mt-1.5 w-full rounded-md bg-surface-muted px-2 py-2 text-base text-primary outline-none ring-1 ring-border"
                />
              )}
            </div>
          ))}
        </div>
        {editing.cards.length === 0 && (
          <p className="mt-4 text-center text-sm text-faint">{t("deck.empty")}</p>
        )}
      </div>
    );
  }

  const usedPresetIds = new Set(
    decks.flatMap((deck) => [deck.name, deck.id, deck.presetId, scenarioIdForDeck(deck)].filter(Boolean))
  );
  const deckTones = assignTones(decks.map((d) => d.id), deckToneOrder);
  const readyPresets = [
    { id: PEOPLE_DECK_ID, icon: "👥", name: t("deck.people"), people: true },
    ...emojiDeckPresets(lang),
    ...scenarioDeckPresets(lang),
  ];
  const freePresets = readyPresets.map((preset, index) => ({ preset, index })).filter(({ preset }) => !preset.premium);
  const premiumPresets = premiumEnabled
    ? readyPresets.map((preset, index) => ({ preset, index })).filter(({ preset }) => preset.premium)
    : [];
  const renderReadyPreset = (preset, index) => {
    const added = preset.people ? peopleOn : usedPresetIds.has(preset.id) || usedPresetIds.has(preset.name);
    const previewing = Boolean(premiumEnabled && preset.premium && !premium && premiumPreviewId === preset.id);
    const tone = swatches[index % swatches.length];
    return (
      <button
        key={preset.id}
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          if (premiumEnabled && preset.premium && !premium) {
            setSaveNote("");
            keepScroll(() => {
              setPremiumPreviewId((current) => (current === preset.id ? "" : preset.id));
            }, e.currentTarget);
            return;
          }
          setPremiumPreviewId("");
          if (preset.people) {
            const anchor = e.currentTarget;
            keepScroll(() => {
              if (peopleOn) {
                const next = decks.filter((d) => d.id !== PEOPLE_DECK_ID);
                commit(next, activeDeckId === PEOPLE_DECK_ID ? next[0]?.id || "" : activeDeckId);
                return;
              }
              const deck = peopleDeckFromPlayers(players, lang);
              commit([...decks, deck], activeDeckId || deck.id);
            }, anchor);
            return;
          }
          addEmojiDeck(preset, e.currentTarget);
        }}
        disabled={!!uploading}
        aria-pressed={added || previewing}
        data-premium-selected={previewing ? "true" : undefined}
        style={{
          backgroundColor: added ? `color-mix(in srgb, ${tone} 58%, #c9c4b6)` : tone,
          opacity: added ? 0.78 : 1,
        }}
        className={`inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-bold text-primary ${
          previewing ? "ring-2 ring-[var(--color-text)]" : "ring-1 ring-border"
        }`}
      >
        {added && <Check className="mr-1 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />}
        <span className="mr-1.5" aria-hidden>
          {preset.icon}
        </span>
        {preset.name}
        {premiumEnabled && preset.premium && !premium ? " · " + t("premium.badge") : ""}
      </button>
    );
  };
  return (
    <>
    <div className="paper rounded-2xl p-4">
      <ul className="flex flex-col gap-2">
        {decks.map((d) => {
          const active = d.id === activeDeckId;
          return (
            <li
              key={d.id}
              style={{ "--paper": active ? deckTones[d.id] : "var(--color-bg)" }}
              className={`paper rounded-xl p-3 ${
                active ? "ring-2 ring-[var(--color-accent-text)]" : ""
              }`}
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPremiumPreviewId("");
                    commit(decks, d.id);
                  }}
                  className="flex min-h-11 min-w-0 flex-1 touch-manipulation items-center gap-2 rounded-lg text-left"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      active ? "bg-accent text-on-accent" : "ring-1 ring-border"
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-primary">{d.name}</span>
                  <span className="shrink-0 text-xs text-muted">{d.cards.length}</span>
                </button>
                {!isPeopleDeck(d) && (
                <button
                  type="button"
                  aria-label={t("deck.edit")}
                  onClick={() => setEditingId(d.id)}
                  className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-soft active:bg-surface-muted"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                )}
                {!isPeopleDeck(d) && !isPremadeDeck(d) && (
                  <button
                    type="button"
                    aria-label={t("account.delete")}
                    onClick={() => requestDeleteDeck(d)}
                    className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-[var(--color-danger)] active:bg-surface-muted"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {d.cards.some((c) => c.type === "image" || c.emoji) && (
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
                  {d.cards.slice(0, 7).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onZoom?.(c)}
                      className="emoji-clip flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center overflow-hidden rounded-md bg-surface ring-1 ring-border"
                    >
                      {c.type === "image" ? (
                        <SafeImage
                          src={resolveSrc(c.src)}
                          alt=""
                          className="h-11 w-11"
                          imgClassName="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="emoji-tile emoji-tile-sm">{c.emoji}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {!deckPlayable(d) && (
                <p className="mt-2 text-xs text-[var(--color-warning)]">
                  {isPeopleDeck(d) ? t("deck.peopleNeed") : t("deck.needFive")}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mb-3 mt-5 flex items-center justify-center gap-2 text-primary">
        <span className="text-lg leading-none" aria-hidden>
          ✨
        </span>
        <h2 className="text-base font-bold">{t("deck.createTitle")}</h2>
      </div>
      <div className="flex flex-col gap-2">
        <AddPanel
          id="ready"
          tone="var(--color-bg)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<span aria-hidden>📚</span>}
          label={t("deck.readyTitle")}
        >
          <p className="mb-3 text-center text-xs leading-relaxed text-muted">{t("deck.readyHint")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {freePresets.map(({ preset, index }) => renderReadyPreset(preset, index))}
          </div>
          {premiumEnabled && premiumPresets.length > 0 && (
            <section className="mt-3" aria-labelledby="ready-premium-heading">
              <div className="mb-3 border-t border-border" role="separator" />
              <h3 id="ready-premium-heading" className="mb-2 text-center text-xs font-bold text-muted">
                {t("premium.rowPremiumDecks")}
              </h3>
              <div className="flex flex-wrap justify-center gap-2" data-pro-deck-chips="">
                {premiumPresets.map(({ preset, index }) => renderReadyPreset(preset, index))}
              </div>
            </section>
          )}
          <AnimatePresence initial={false}>
            {premiumEnabled && premiumPreview && !premium && (
              <motion.div
                key="premium-preview"
                data-premium-preview=""
                initial={{ height: 0, opacity: 0, y: -10 }}
                animate={{ height: "auto", opacity: 1, y: 0 }}
                exit={{ height: 0, opacity: 0, y: -8 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="overflow-hidden"
              >
                <div className="mt-4 overflow-hidden rounded-[1.4rem] bg-surface text-center ring-1 ring-border">
                  <div className="border-b border-border bg-[color-mix(in_srgb,var(--color-accent)_22%,var(--color-surface))] px-3 py-2.5">
                    <p className="text-center text-sm font-black text-primary">
                      <span className="mr-1.5" aria-hidden>
                        {premiumPreview.icon}
                      </span>
                      {premiumPreview.name}
                    </p>
                  </div>
                  <div className="px-3 py-3">
                    <p className="text-center text-lg font-semibold leading-snug text-primary">
                      {t("premium.previewCards", { cards: premiumPreview.cards.length })}
                      {" + "}
                      {t("premium.previewFunny", { prompts: promptSuggestions(lang, premiumPreview).length })}
                    </p>
                    <div className="mx-auto mt-3 w-full max-w-[22rem]">
                      <div className="-mx-1.5 w-[calc(100%+0.75rem)]">
                        <PreviewFan cards={premiumPreview.cards} tones={previewTones} />
                      </div>
                    </div>
                    {previewError && (
                      <p role="alert" className="mt-2 text-center text-sm font-semibold text-[var(--color-danger)]">
                        {previewError}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewError("");
                        setSaveNote("");
                        openPremium();
                      }}
                      className="mx-auto mt-3 flex min-h-10 w-fit items-center justify-center rounded-2xl bg-accent px-4 py-2 text-sm font-black text-on-accent ring-1 ring-border disabled:opacity-60"
                    >
                      {t("premium.buy")}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </AddPanel>
        <AddPanel
          id="photos"
          tone="var(--tone-blush)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<Camera className="h-4 w-4" />}
          label={t("deck.photos")}
        >
          <PhotoCreate
            disabled={!!uploading}
            onCreate={createDeckFromPhotos}
            t={t}
          />
        </AddPanel>
        <AddPanel
          id="search"
          tone="var(--tone-sage)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<Search className="h-4 w-4" />}
          label={t("pin.searchTitle")}
        >
          <PinterestPicker
            embedded
            disabled={!!uploading}
            onAdd={(items, query) => addPinterestCards(null, items, query)}
          />
        </AddPanel>
        <AddPanel
          id="board"
          tone="var(--tone-rose)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<Link2 className="h-4 w-4" />}
          label={t("pin.boardTitle")}
        >
          <PinterestBoard embedded disabled={!!uploading} onCreate={addBoardDeck} />
        </AddPanel>
        <AddPanel
          id="text"
          tone="var(--tone-lilac)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<span aria-hidden>✏️</span>}
          label={t("deck.textTitle")}
        >
          <p className="mb-3 text-center text-xs leading-relaxed text-muted">{t("deck.textHint")}</p>
          <EmojiTextDeck
            disabled={!!uploading}
            maxCards={cardLimit}
            onLimit={() => {
              if (!premium) openPremium();
            }}
            onCreate={(deck) => {
              commit([...decks, deck], decks.length === 0 ? deck.id : activeDeckId);
            }}
          />
        </AddPanel>
      </div>
      <AnimatePresence>
        {uploading && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-surface-muted px-4 py-3 text-sm font-semibold text-primary ring-1 ring-border"
          >
            <Spinner />
            {t("deck.uploading", uploading)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    <div className="mt-3" id="deck-account">
      {saveNote && (
        <p role="status" className="mb-2 text-center text-sm font-semibold text-primary">
          {saveNote}
        </p>
      )}
      {uploadError && (
        <p role="alert" className="mb-2 text-center text-sm font-semibold text-[var(--color-danger)]">
          {uploadError}
        </p>
      )}
      {email ? (
        <AccountBox />
      ) : (
        <AddPanel
          id="account"
          tone="#f8f3e9"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<UserRound className="h-4 w-4" />}
          label={t("account.compact")}
        >
          <AccountBox bare />
        </AddPanel>
      )}
    </div>
    {pendingDelete &&
      createPortal(
        <DeleteDeckConfirm
          busy={deleteBusy}
          error={deleteError}
          onCancel={() => {
            if (deleteBusy) return;
            setPendingDelete(null);
            setDeleteError("");
          }}
          onConfirm={confirmDeleteDeck}
        />,
        document.body
      )}
    </>
  );
}

function DeleteDeckConfirm({ busy, error, onCancel, onConfirm }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);

  useEffect(() => {
    dialogRef.current?.querySelector("button")?.focus();
    function onKey(e) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-overlay p-4 sm:items-center"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-deck-title"
        aria-describedby="delete-deck-body"
        className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-lg ring-1 ring-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-deck-title" className="text-lg font-black text-primary">
          {t("deck.deleteConfirmTitle")}
        </h2>
        <p id="delete-deck-body" className="mt-2 text-sm leading-relaxed text-muted">
          {t("deck.deleteConfirmBody")}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-[var(--color-danger)]">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t("deck.deleteCancel")}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy}>
            {t("deck.deleteConfirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function footerLimit() {
  const footer = document.querySelector(".safe-bottom.sticky");
  return footer ? footer.getBoundingClientRect().top : window.innerHeight;
}

// The preview stays in the page under the Pro chips. If opening it would hide
// the cards, See Pro, or the panel edge under the sticky Start game bar, scroll
// once so that in-flow preview clears the bar. Later scrolling is left to the
// player: re-applying this scroll on every scroll event pinned the page and
// made the lobby impossible to move, especially on a phone.
function revealPreviewOnce(slot, card) {
  const gap = 12;
  const limit = footerLimit();
  const height = card.offsetHeight;
  const inner = slot.parentElement;
  const padBottom = inner ? parseFloat(getComputedStyle(inner).paddingBottom) || 0 : 12;
  const slotRect = slot.getBoundingClientRect();
  const naturalTop = slotRect.top;
  const naturalBottom = naturalTop + height;
  const naturalPanelBottom = naturalBottom + padBottom;
  const fits =
    naturalTop >= 8 &&
    naturalBottom <= limit - gap &&
    naturalPanelBottom <= limit - gap;
  if (fits || !(naturalPanelBottom > limit - gap)) return;

  const scroller = document.scrollingElement || document.documentElement;
  const overflow = naturalPanelBottom - (limit - gap);
  // Keep the in-flow card on screen. A larger scroll would push its top
  // above the viewport before the panel clears the sticky bar.
  const topRoom = Math.max(0, naturalTop - 8);
  const room = Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop);
  const delta = Math.min(overflow, topRoom, room);
  if (delta > 0.5) scroller.scrollTop += delta;
}

function PremiumDeckPreview({ preview, previewError, onBuy }) {
  const { t, lang } = useI18n();
  const slotRef = useRef(null);
  const cardRef = useRef(null);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const card = cardRef.current;
    if (!slot || !card) return undefined;
    revealPreviewOnce(slot, card);
    const scroller = document.scrollingElement || document.documentElement;
    const placed = scroller.scrollTop;
    // One follow-up frame catches the card fan finishing its first measure.
    // Skip it if the player has already scrolled, and never listen for scroll:
    // re-applying the reveal on every scroll event pinned the page.
    const frame = requestAnimationFrame(() => {
      if (Math.abs(scroller.scrollTop - placed) > 2) return;
      revealPreviewOnce(slot, card);
    });
    return () => cancelAnimationFrame(frame);
  }, [preview.id, previewError]);

  return (
    <div ref={slotRef} className="relative mt-3">
      <div
        ref={cardRef}
        className="pro-preview-card overflow-hidden rounded-2xl bg-surface px-4 py-3.5 text-left ring-1 ring-border"
      >
        <p className="text-center text-sm font-bold text-primary">
          <span className="mr-1.5" aria-hidden>
            {preview.icon}
          </span>
          {preview.name}
        </p>
        <p className="mt-1 text-center text-xs font-semibold text-soft">
          {t("premium.previewCount", {
            cards: preview.cards.length,
            prompts: promptSuggestions(lang, preview).length,
          })}
        </p>
        <CardFan cards={preview.cards} />
        {previewError && (
          <p role="alert" className="mt-2 text-center text-sm font-semibold text-[var(--color-danger)]">
            {previewError}
          </p>
        )}
        <button
          type="button"
          onClick={onBuy}
          className="see-pro-button mt-3 min-h-11 w-full rounded-xl px-3 py-2 text-sm font-bold text-on-accent ring-1 ring-border disabled:opacity-60"
        >
          {t("premium.buy")}
        </button>
      </div>
    </div>
  );
}

function isFlagEmoji(value) {
  const emoji = String(value || "");
  return /(?:\p{Regional_Indicator}){2}/u.test(emoji) || /\u{1F3F4}/u.test(emoji);
}

function fanCardIsPhoto(card) {
  return Boolean(card && (card.type === "image" || (typeof card.src === "string" && card.src.length > 0)));
}

// Photo, flag, Night out, and Travel days cards read as pictures. Dream jobs
// and other illustration emoji keep the smaller glyph unless a later pack
// uses the same picture ids.
function fanCardFillsPicture(card) {
  if (!card) return false;
  if (fanCardIsPhoto(card) || isFlagEmoji(card.emoji)) return true;
  const id = String(card.id || "");
  return id.startsWith("night-") || id.startsWith("trip-") || id.startsWith("country-");
}

// Premium preview fan: three center cards stay fully colored, and each card
// further to the side is rotated outward and less saturated. Cards stay nearly
// square, like the emoji and picture tiles, and the stage clips with padding.
function CardFan({ cards }) {
  const shown = (cards || []).slice(0, 7);
  const mid = (shown.length - 1) / 2;
  const stageRef = useRef(null);
  const [stageWidth, setStageWidth] = useState(320);

  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const measure = () => setStageWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const compact = stageWidth > 0 && stageWidth < 420;
  const cardSize = compact ? 72 : 84;
  // Leave a little edge room for the rotated outer cards, then space the
  // stack so more of each card behind the front one stays visible.
  const pad = compact ? 14 : 12;
  const inner = Math.max(cardSize, (stageWidth || cardSize) - pad * 2);
  const maxSpread = Math.max(0, (inner - cardSize) / 2);
  const step = shown.length > 1 ? Math.min(cardSize * 0.52, maxSpread / Math.max(mid, 1)) : 0;
  const stageHeight = cardSize + 16;
  const cardTop = Math.round((stageHeight - cardSize) / 2);

  return (
    <div ref={stageRef} className="pro-preview-fan relative mx-auto mt-3 w-full">
      <div className="relative mx-auto w-full" style={{ height: stageHeight }}>
        {shown.map((card, index) => {
          const offset = index - mid;
          const distance = Math.abs(offset);
          const saturation = Math.max(0.4, 1 - distance * 0.18);
          const rotate = offset * 5;
          const shift = offset * step;
          const tone = swatches[index % swatches.length];
          const photo = fanCardIsPhoto(card);
          const fill = fanCardFillsPicture(card);
          return (
            <div
              key={card.id}
              className="emoji-clip absolute left-1/2 flex items-center justify-center rounded-2xl shadow-sm ring-1 ring-black/5"
              style={{
                top: cardTop,
                width: cardSize,
                height: cardSize,
                backgroundColor: tone,
                zIndex: 20 - Math.round(distance * 2),
                transform: `translateX(calc(-50% + ${shift}px)) rotate(${rotate}deg)`,
                filter: `saturate(${saturation})`,
              }}
            >
              {photo ? (
                <SafeImage
                  src={resolveSrc(card.src)}
                  alt=""
                  className="pro-preview-fan-photo"
                  imgClassName="h-full w-full object-cover"
                />
              ) : (
                <span className={`emoji-glyph emoji-glyph-fan${fill ? " emoji-glyph-fan-fill" : ""}`} aria-hidden>
                  {card.emoji}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <ul className="sr-only">
        {(cards || []).map((card) => (
          <li key={card.id}>{card.label}</li>
        ))}
      </ul>
    </div>
  );
}

function PhotoCreate({ disabled, onCreate, t }) {
  const fileRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [name, setName] = useState("");
  const [previews, setPreviews] = useState([]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  function pick(list) {
    const next = Array.from(list || []);
    if (next.length === 0) return;
    setFiles((prev) => [...prev, ...next]);
  }

  async function submit() {
    if (disabled || files.length === 0 || !name.trim()) return;
    const ok = await onCreate(files, name);
    if (ok) {
      setFiles([]);
      setName("");
    }
  }

  return (
    <div>
      <p className="mb-3 text-xs leading-relaxed text-muted">{t("deck.photosHint")}</p>
      {files.length === 0 ? (
        <label
<<<<<<< HEAD
          className={`flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl bg-[color-mix(in_srgb,var(--tone-blush)_52%,var(--color-surface))] px-4 py-5 text-sm font-bold text-primary active:opacity-90 ${
=======
          className={`flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl bg-[color-mix(in_srgb,var(--tone-blush)_46%,var(--color-surface))] px-4 py-5 text-sm font-bold text-primary active:opacity-90 ${
>>>>>>> dc4b394 (Keep the Premium preview steady and tighten its pack controls.)
            disabled ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <Camera className="h-6 w-6" />
          {t("deck.fromGallery")}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,image/heic,image/heif,.heic,.heif"
            multiple
            disabled={disabled}
            className="sr-only"
            aria-label={t("deck.fromGallery")}
            onChange={(e) => {
              pick(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {previews.slice(0, 8).map((src) => (
              <SafeImage
                key={src}
                src={src}
                alt=""
                className="h-16 w-16 shrink-0 rounded-lg ring-1 ring-border"
                imgClassName="h-full w-full object-cover"
              />
            ))}
          </div>
          <p className="text-sm font-bold text-primary">
            {t("deck.photoChosen", { count: files.length })}
          </p>
          <label
            className={`inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-soft underline ${
              disabled ? "pointer-events-none opacity-50" : ""
            }`}
          >
            {t("deck.photoMore")}
            <input
              type="file"
              accept="image/*,image/heic,image/heif,.heic,.heif"
              multiple
              disabled={disabled}
              className="sr-only"
              aria-label={t("deck.photoMore")}
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-primary">
              {t("deck.customName")}
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              placeholder={t("deck.customNamePlaceholder")}
              className="w-full rounded-xl bg-surface-muted px-3 py-3 text-base font-bold text-primary outline-none placeholder:font-bold placeholder:text-faint"
            />
          </label>
          <button
            type="button"
            onClick={submit}
            disabled={disabled || !name.trim() || files.length === 0}
            className="min-h-12 touch-manipulation rounded-xl bg-accent py-3 text-sm font-bold text-on-accent disabled:opacity-40"
          >
            {t("deck.photoCreate")}
          </button>
        </div>
      )}
    </div>
  );
}

const PREVIEW_CLEAR_CARDS = 3;

const PREVIEW_FAN = [
  { x: 2, y: 28, r: -6 },
  { x: -70, y: 10, r: 13 },
  { x: 74, y: 18, r: -17 },
  { x: -46, y: -6, r: 8 },
  { x: 34, y: -14, r: -10 },
  { x: -22, y: -22, r: 16 },
  { x: 48, y: 2, r: 4 },
  { x: -52, y: 16, r: -12 },
  { x: 8, y: -28, r: 3 },
  { x: 40, y: -18, r: -14 },
  { x: -36, y: -8, r: 19 },
  { x: 18, y: 0, r: -3 },
  { x: -50, y: 12, r: 9 },
  { x: 54, y: -10, r: -11 },
  { x: -12, y: 20, r: 15 },
  { x: 26, y: -24, r: -7 },
];

function PreviewFan({ cards, tones }) {
  const clearCount = Math.min(PREVIEW_CLEAR_CARDS, cards.length);
  const fanRef = useRef(null);
  const [fanWidth, setFanWidth] = useState(320);
  useLayoutEffect(() => {
    const node = fanRef.current;
    if (!node) return undefined;
    const update = () => setFanWidth(node.clientWidth || 320);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  let cardW = 112;
  let cardH = 154;
  let spread = 1;
  for (let step = 0; step < 9; step += 1) {
    cardH = Math.round(cardW * (154 / 112));
    const tilt = (19 * Math.PI) / 180;
    const halfReach = (cardW / 2) * Math.cos(tilt) + (cardH / 2) * Math.sin(tilt);
    const maxOffset = fanWidth / 2 - halfReach - 4;
    spread = Math.max(0.4, Math.min(1.08, maxOffset / 74));
    if (maxOffset >= cardW * 0.62 || cardW <= 80) break;
    cardW -= 4;
  }
  const scale = cardH / 154;
  const sideShift = 70 * spread < cardW / 2 + 6;
  const media = cardW >= 104 ? "xl" : "lg";
  return (
    <div
      ref={fanRef}
      className="relative mx-auto w-full"
      style={{ height: Math.round(216 * scale) }}
      data-preview-fan={cards.length}
    >
      {cards.map((card, index) => {
        const color = tones[card.id];
        const clear = index < clearCount;
        const depth = Math.max(0, index - clearCount + 1);
        const pose = PREVIEW_FAN[index % PREVIEW_FAN.length];
        const wash = clear ? 82 : Math.max(8, 70 - depth * 7);
        return (
          <div
            key={card.id}
            data-preview-card={index + 1}
            className={`absolute flex flex-col overflow-hidden rounded-[1.15rem] px-1.5 pb-2 pt-2 ring-1 ring-border ${
              sideShift && index === 1 ? "items-start" : sideShift && index === 2 ? "items-end" : "items-center"
            }`}
            style={{
              width: cardW,
              height: cardH,
              left: `calc(50% + ${Math.round(pose.x * spread)}px)`,
              top: Math.round((28 + pose.y) * scale),
              zIndex: cards.length - index,
              opacity: 1,
              filter: clear ? "none" : `saturate(${Math.max(0.05, 1 - depth * 0.11)})`,
              transform: `translateX(-50%) rotate(${pose.r}deg)`,
              backgroundColor: `color-mix(in srgb, ${color} ${wash}%, var(--color-surface))`,
            }}
          >
            <CardMedia card={card} size={media} />
            <span className="mt-1 max-w-full rounded-full bg-surface px-1.5 py-0.5 text-center text-[11px] font-bold leading-tight text-primary ring-1 ring-border">
              {card.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function AddPanel({ id, open, setOpen, icon, label, tone, children }) {
  const expanded = open === id;
  return (
    <div className="paper rounded-xl text-primary" style={{ "--paper": tone || "var(--color-surface)" }}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setOpen(expanded ? null : id)}
        className="flex min-h-12 w-full items-center gap-2 px-3 py-3 text-left text-sm font-bold text-primary"
      >
        <span className="flex w-4 justify-center text-primary">{icon}</span>
        <span className="flex-1 text-center">{label}</span>
        <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
