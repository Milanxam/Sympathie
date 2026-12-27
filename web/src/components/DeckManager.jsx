import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronDown,
  Check,
  FolderOpen,
  GitMerge,
  Link2,
  Pencil,
  Search,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { MAX_DECK_CARDS, PEOPLE_DECK_ID, customDeckCardCap, deckIcon, deckPlayable, emojiDeckPresets, isCustomDeck, isPeopleDeck, isPremadeDeck, loadCreatedDecks, newCardId, newId, peopleDeckFromPlayers, promptSuggestions, saveCreatedDecks, scenarioDeckPresets, scenarioIdForDeck } from "../decks.js";
import { assignTones, deckToneOrder, swatches } from "../theme.js";
import { useI18n } from "../i18n.js";
import { uploadImage, thumbSrc, importSearchedImage, searchBoard, downscaleImage } from "../net.js";
import { useAuth } from "../auth.js";
import AccountBox from "./AccountBox.jsx";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";
import { Button, SafeImage, Spinner } from "./ui.jsx";
import EmojiTextDeck from "./EmojiTextDeck.jsx";
import PinterestBoard from "./PinterestBoard.jsx";
import PinterestPicker from "./PinterestPicker.jsx";

// DeckManager is the host's lobby deck library editor. It manages a working
// copy of the decks and calls onChange(decks, activeDeckId) after every change
// so the lobby can sync the library to the server.
export default function DeckManager({ decks, activeDeckId, players, onChange, onZoom }) {
  const { t, lang } = useI18n();
  const peopleOn = decks.some((d) => d.id === PEOPLE_DECK_ID);
  const { email, premium, deckLimit, cardLimit, saveDeck, listDecks, deleteDeck: deleteSavedDeck } = useAuth();
  const { openPremium, showFreeLimit } = usePremiumSheet();
  const { premiumEnabled } = useFeatures();
  const [saveNote, setSaveNote] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [premiumPreviewId, setPremiumPreviewId] = useState("");
  const premiumPreview =
    premiumEnabled && premiumPreviewId && !premium
      ? scenarioDeckPresets(lang).find((preset) => preset.id === premiumPreviewId && preset.premium) || null
      : null;
  const [editingId, setEditingId] = useState(null);
  const [addOpen, setAddOpen] = useState(null);
  const [uploading, setUploading] = useState(null); // { done, total } | null
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [createdDecks, setCreatedDecks] = useState(() => loadCreatedDecks());
  const [menuDeckId, setMenuDeckId] = useState(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const fileRef = useRef(null);
  const decksRef = useRef(decks);
  decksRef.current = decks;
  const deletedIdsRef = useRef(new Set());
  const savingRef = useRef(new Map());
  const createdRef = useRef(createdDecks);
  createdRef.current = createdDecks;
  const longPressRef = useRef(null);
  const deckLimitPopupRef = useRef(false);

  const editing = decks.find((d) => d.id === editingId);

  function customDeckCap() {
    if (premium) return Number(deckLimit) || 30;
    return 3;
  }

  function customDeckCount() {
    const ids = new Set();
    for (const deck of createdRef.current) {
      if (isCustomDeck(deck)) ids.add(deck.id);
    }
    for (const deck of decksRef.current) {
      if (isCustomDeck(deck)) ids.add(deck.id);
    }
    return ids.size;
  }

  function blockedByDeckLimit() {
    if (customDeckCount() < customDeckCap()) return false;
    if (!premium && premiumEnabled) {
      showFreeLimit({ kind: "decks", limit: 3 });
    } else {
      setSaveNote(t("account.deckLimit"));
    }
    return true;
  }

  function customCardCap() {
    if (premium) return Number(cardLimit) || customDeckCardCap(true);
    return customDeckCardCap(false);
  }

  function cardCapFor(deck) {
    return isCustomDeck(deck) ? customCardCap() : MAX_DECK_CARDS;
  }

  function showCardLimit(deck) {
    const custom = !deck || isCustomDeck(deck);
    const limit = custom ? customCardCap() : MAX_DECK_CARDS;
    showFreeLimit({ kind: "cards", limit, seePro: custom && !premium });
  }

  function clipCustomDeck(deck) {
    if (!isCustomDeck(deck)) return deck;
    const cap = customCardCap();
    if ((deck.cards || []).length <= cap) return deck;
    return { ...deck, cards: deck.cards.slice(0, cap) };
  }

  function blockedByCardLimit(deck, extra = 1) {
    const count = deck?.cards?.length || 0;
    const cap = cardCapFor(deck);
    if (count < cap && count + extra <= cap) return false;
    showCardLimit(deck);
    return true;
  }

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
      const savedMine = (data.decks || [])
        .filter((deck) => deck?.mine !== false && deck?.name)
        .map((deck) => ({
          id: deck.clientId || deck.id,
          name: deck.name,
          prompt: deck.prompt || "",
          cards: deck.cards || [],
        }))
        .filter(isCustomDeck);
      if (savedMine.length) {
        setCreatedDecks((current) => {
          const next = [...current];
          for (const deck of savedMine) {
            if (deletedIdsRef.current.has(deck.id)) continue;
            const index = next.findIndex((item) => item.id === deck.id);
            if (index >= 0) next[index] = deck;
            else next.push(deck);
          }
          return next;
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
    saveCreatedDecks(createdDecks);
  }, [createdDecks]);

  useEffect(() => {
    const current = decksRef.current;
    if (!current.some((deck) => isCustomDeck(deck) && (deck.cards || []).length > customCardCap())) return;
    const next = current.map(clipCustomDeck);
    decksRef.current = next;
    commit(next);
    // Clip stored custom decks down to this account's card cap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decks, premium, cardLimit]);

  useEffect(() => {
    setCreatedDecks((current) => {
      let changed = false;
      const next = [...current];
      for (const deck of decks) {
        if (!isCustomDeck(deck) || deletedIdsRef.current.has(deck.id)) continue;
        const snapshot = {
          id: deck.id,
          name: deck.name,
          prompt: deck.prompt || "",
          icon: deck.icon || "",
          cards: deck.cards || [],
        };
        const index = next.findIndex((item) => item.id === deck.id);
        if (index < 0) {
          next.push(snapshot);
          changed = true;
        } else if (JSON.stringify(next[index]) !== JSON.stringify(snapshot)) {
          next[index] = snapshot;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [decks]);

  useEffect(() => {
    if (!menuDeckId && !mergeOpen) return undefined;
    function close(event) {
      if (event.target.closest?.("[data-deck-menu]")) return;
      if (event.target.closest?.("[data-merge-menu]")) return;
      setMenuDeckId(null);
      setMergeOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") {
        setMenuDeckId(null);
        setMergeOpen(false);
      }
    }
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuDeckId, mergeOpen]);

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
        const job = saveDeck({
          id: deck.id,
          name: deck.name,
          prompt: deck.prompt || "",
          cards: (deck.cards || []).slice(0, customCardCap()),
        })
          .then(() => setSaveNote(""))
          .catch((err) => {
            if (err.code === "card_limit") {
              showCardLimit(deck);
              return;
            }
            if (err.code !== "deck_limit") return;
            if (premiumEnabled && !premium) {
              if (!deckLimitPopupRef.current) {
                deckLimitPopupRef.current = true;
                showFreeLimit({ kind: "decks", limit: 3 });
              }
              return;
            }
            setSaveNote(t("account.deckLimit"));
          });
        savingRef.current.set(deck.id, job);
        job.finally(() => {
          if (savingRef.current.get(deck.id) === job) savingRef.current.delete(deck.id);
        });
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [email, decks, saveDeck, premiumEnabled, premium, cardLimit, showFreeLimit, t]);

  function commit(nextDecks, nextActive = activeDeckId) {
    const clipped = nextDecks.map(clipCustomDeck);
    let active = nextActive;
    if (!clipped.some((d) => d.id === active)) {
      active = clipped[0]?.id || "";
    }
    onChange(clipped, active);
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
    if (blockedByDeckLimit()) return false;
    setUploadError("");
    setUploading({ done: 0, total: list.length });
    const cards = [];
    for (const file of list) {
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
    if (cards.length < list.length) {
      setUploadError(t("deck.uploadPartial", { done: cards.length, total: list.length }));
    }
    if (cards.length > customCardCap()) {
      cards.length = customCardCap();
      showCardLimit(null);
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

  async function addPinterestCards(targetId, items, query, nameOverride) {
    if (!items?.length) return;
    if (!targetId && blockedByDeckLimit()) return;
    const target = targetId ? decksRef.current.find((d) => d.id === targetId) : null;
    if (target && blockedByCardLimit(target)) return;
    setUploading({ done: 0, total: items.length });
    const cards = [];
    for (const item of items) {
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
      const next = latest.map((d) => {
        if (d.id !== targetId) return d;
        const room = Math.max(0, cardCapFor(d) - d.cards.length);
        if (cards.length > room) {
          showCardLimit(d);
        }
        return { ...d, cards: [...d.cards, ...cards.slice(0, room)] };
      });
      decksRef.current = next;
      commit(next);
      return;
    }
    if (cards.length > customCardCap()) {
      cards.length = customCardCap();
      showCardLimit(null);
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
    if (blockedByDeckLimit()) return;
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
    if (!deck || isPeopleDeck(deck)) return;
    setMenuDeckId(null);
    setDeleteError("");
    setPendingDelete(deck);
  }

  function removeDeckFromGame(deck) {
    if (!deck) return;
    setMenuDeckId(null);
    const next = decksRef.current.filter((item) => item.id !== deck.id);
    decksRef.current = next;
    commit(next, activeDeckId === deck.id ? next[0]?.id || "" : activeDeckId);
  }

  function addCreatedDeck(deck) {
    if (!deck || decksRef.current.some((item) => item.id === deck.id)) return;
    const copy = {
      id: deck.id,
      name: deck.name,
      prompt: deck.prompt || "",
      ...(deck.icon ? { icon: deck.icon } : {}),
      cards: (deck.cards || []).map((card) => ({ ...card })),
    };
    const next = [...decksRef.current, copy];
    decksRef.current = next;
    commit(next, decksRef.current.length === 1 ? copy.id : activeDeckId);
  }

  function toggleCreatedDeck(deck, anchor) {
    keepScroll(() => {
      if (decksRef.current.some((item) => item.id === deck.id)) removeDeckFromGame(deck);
      else addCreatedDeck(deck);
    }, anchor);
  }

  function mergeDecks(targetId, sourceId) {
    if (!targetId || !sourceId || targetId === sourceId) return;
    const latest = decksRef.current;
    const target = latest.find((deck) => deck.id === targetId);
    const source = latest.find((deck) => deck.id === sourceId);
    if (!target || !source) return;
    const merged = [...target.cards, ...source.cards.map((card) => ({ ...card, id: newCardId() }))];
    const cap = cardCapFor(target);
    if (merged.length > cap) {
      showCardLimit(target);
    }
    const cards = merged.slice(0, cap);
    const next = latest
      .filter((deck) => deck.id !== sourceId)
      .map((deck) => (deck.id === targetId ? { ...deck, cards } : deck));
    decksRef.current = next;
    commit(next, activeDeckId === sourceId ? targetId : activeDeckId);
    setMergeOpen(false);
  }

  function startLongPress(deck) {
    clearLongPress();
    longPressRef.current = {
      fired: false,
      timer: window.setTimeout(() => {
        if (!longPressRef.current) return;
        longPressRef.current.fired = true;
        requestDeleteDeck(deck);
      }, 550),
    };
  }

  function clearLongPress() {
    if (longPressRef.current?.timer) window.clearTimeout(longPressRef.current.timer);
    if (longPressRef.current) longPressRef.current.timer = null;
  }

  async function purgeAccountDeck(deck) {
    const wipe = async () => {
      try {
        await deleteSavedDeck(deck.id);
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    };
    // Capture an in-flight save before the first delete. It can finish after that delete.
    const pendingSave = savingRef.current.get(deck.id);
    await wipe();
    if (pendingSave) {
      await pendingSave.catch(() => {});
      await wipe();
    }
  }

  function dropDeckLocally(deck) {
    const next = decksRef.current.filter((item) => item.id !== deck.id);
    decksRef.current = next;
    commit(next);
    setCreatedDecks((current) => current.filter((item) => item.id !== deck.id));
    if (editingId === deck.id) setEditingId(null);
  }

  function restoreDeletedDeck(deck, created) {
    deletedIdsRef.current.delete(deck.id);
    if (!decksRef.current.some((item) => item.id === deck.id)) {
      const next = [...decksRef.current, deck];
      decksRef.current = next;
      commit(next);
    }
    setCreatedDecks((current) => (current.some((item) => item.id === deck.id) ? current : created));
    setDeleteError(t("deck.deleteFailed"));
  }

  async function confirmDeleteDeck() {
    const deck = pendingDelete;
    if (!deck || isPeopleDeck(deck)) {
      setPendingDelete(null);
      return;
    }
    if (deleteBusy) return;
    setDeleteError("");
    deletedIdsRef.current.add(deck.id);
    const createdSnapshot = createdRef.current;
    dropDeckLocally(deck);
    deckLimitPopupRef.current = false;
    setPendingDelete(null);
    setDeleteBusy(false);
    if (!email || isPremadeDeck(deck)) return;
    try {
      await purgeAccountDeck(deck);
    } catch {
      restoreDeletedDeck(deck, createdSnapshot);
    }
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
    const current = latest.find((d) => d.id === deckId);
    if (blockedByCardLimit(current)) return;
    const next = latest.map((d) =>
      d.id === deckId ? { ...d, cards: [...d.cards, card] } : d
    );
    decksRef.current = next;
    commit(next);
  }

  async function onFiles(deckId, fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const current = decksRef.current.find((d) => d.id === deckId);
    if (blockedByCardLimit(current)) return;
    setUploadError("");
    setUploading({ done: 0, total: files.length });
    let added = 0;
    for (const file of files) {
      const latest = decksRef.current.find((d) => d.id === deckId);
      if ((latest?.cards?.length || 0) >= cardCapFor(latest)) {
        showCardLimit(latest);
        break;
      }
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
    else if (added < files.length) setUploadError(t("deck.uploadPartial", { done: added, total: files.length }));
  }

  if (editing) {
    const isPhoto =
      editing.cards.every((c) => c.type === "image") || editing.cards.length === 0;
    return (
      <div className="rounded-2xl bg-surface p-4 ring-1 ring-border">
        <button
          type="button"
          onClick={() => {
            setMergeOpen(false);
            setEditingId(null);
          }}
          className="mb-3 flex items-center gap-1 text-sm font-semibold text-soft"
        >
          <ArrowLeft className="h-4 w-4" /> {t("deck.done")}
        </button>
        <div className="relative mb-3 flex items-stretch gap-2">
          <input
            value={editing.name}
            onChange={(e) => renameDeck(editing.id, e.target.value)}
            aria-label={t("deck.customName")}
            className="min-w-0 flex-1 rounded-xl bg-surface-muted px-3 py-2 text-lg font-bold text-primary outline-none ring-1 ring-border focus:ring-2 focus:ring-[var(--color-accent)]"
          />
          {decks.some((deck) => deck.id !== editing.id) && (
            <div className="relative shrink-0" data-merge-menu="">
              <button
                type="button"
                aria-label={t("deck.merge")}
                aria-haspopup="listbox"
                aria-expanded={mergeOpen}
                onClick={() => setMergeOpen((open) => !open)}
                className="flex h-full min-h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-primary ring-1 ring-border"
              >
                <GitMerge className="h-4 w-4" />
              </button>
              {mergeOpen && (
                <div
                  role="listbox"
                  aria-label={t("deck.mergePick")}
                  className="absolute right-0 z-40 mt-1 min-w-44 overflow-hidden rounded-xl bg-surface py-1 shadow-lg ring-1 ring-border"
                >
                  <p className="px-3 py-2 text-xs font-bold text-muted">{t("deck.mergePick")}</p>
                  {decks
                    .filter((deck) => deck.id !== editing.id)
                    .map((deck) => (
                      <button
                        key={deck.id}
                        type="button"
                        role="option"
                        onClick={() => mergeDecks(editing.id, deck.id)}
                        className="flex min-h-11 w-full items-center px-3 text-left text-sm font-bold text-primary"
                      >
                        {deck.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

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
                    src={thumbSrc(c.src, 240)}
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
            setPremiumPreviewId((current) => {
              const next = current === preset.id ? "" : preset.id;
              if (next) showFreeLimit({ kind: "proDeck" });
              return next;
            });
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
        style={{
          backgroundColor: added ? `color-mix(in srgb, ${tone} 58%, #c9c4b6)` : tone,
          opacity: added ? 0.78 : 1,
        }}
        className={`inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-bold text-primary ${
          previewing ? "ring-2 ring-[var(--color-accent-text)]" : "ring-1 ring-border"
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
      {deleteError && !pendingDelete && (
        <p role="alert" className="mb-2 text-center text-sm font-semibold text-[var(--color-danger)]">
          {deleteError}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {decks.map((d) => {
          const active = d.id === activeDeckId;
          return (
            <li
              key={d.id}
              style={{ "--paper": active ? deckTones[d.id] : "var(--color-bg)" }}
              className={`paper rounded-xl p-3 ${
                active ? "ring-2 ring-[var(--color-accent-text)]" : ""
              } ${menuDeckId === d.id ? "relative z-30" : ""}`}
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
                  <div className="relative flex shrink-0 items-center" data-deck-menu="">
                    <button
                      type="button"
                      aria-label={t("deck.menu")}
                      aria-haspopup="menu"
                      aria-expanded={menuDeckId === d.id}
                      onClick={() => setMenuDeckId((current) => (current === d.id ? null : d.id))}
                      className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-soft active:bg-surface-muted"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${t("deck.remove")} ${d.name}`}
                      data-deck-remove={d.id}
                      onClick={() => removeDeckFromGame(d)}
                      className="flex h-11 w-8 touch-manipulation items-center justify-center rounded-lg text-soft active:bg-surface-muted"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    {menuDeckId === d.id && (
                      <div
                        role="menu"
                        className="absolute right-0 top-full z-40 mt-1 min-w-36 overflow-hidden rounded-xl bg-surface py-1 shadow-lg ring-1 ring-border"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuDeckId(null);
                            setMergeOpen(false);
                            setEditingId(d.id);
                          }}
                          className="flex min-h-11 w-full items-center px-3 text-left text-sm font-bold text-primary"
                        >
                          {t("deck.edit")}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => removeDeckFromGame(d)}
                          className="flex min-h-11 w-full items-center px-3 text-left text-sm font-bold text-primary"
                        >
                          {t("deck.remove")}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => requestDeleteDeck(d)}
                          className="flex min-h-11 w-full items-center px-3 text-left text-sm font-bold text-[var(--color-danger)]"
                        >
                          {t("deck.deleteConfirm")}
                        </button>
                      </div>
                    )}
                  </div>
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
                          src={thumbSrc(c.src, 128)}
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

      {createdDecks.length > 0 && (
        <div className="mt-5" id="my-decks">
          <AddPanel
            id="mine"
            tone="var(--color-bg)"
            open={addOpen}
            setOpen={setAddOpen}
            icon={<FolderOpen className="h-4 w-4" />}
            label={t("deck.mineTitle")}
          >
            <p className="mb-3 text-center text-xs leading-relaxed text-muted">{t("deck.mineHint")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {createdDecks.map((deck, index) => {
                const added = decks.some((item) => item.id === deck.id);
                const tone = swatches[index % swatches.length];
                const icon = deckIcon(deck);
                return (
                  <button
                    key={deck.id}
                    type="button"
                    data-my-deck={deck.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      if (e.pointerType === "mouse") return;
                      startLongPress(deck);
                    }}
                    onPointerUp={clearLongPress}
                    onPointerLeave={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={(e) => {
                      if (longPressRef.current?.fired) {
                        longPressRef.current.fired = false;
                        return;
                      }
                      toggleCreatedDeck(deck, e.currentTarget);
                    }}
                    disabled={!!uploading}
                    aria-pressed={added}
                    style={{
                      backgroundColor: added ? `color-mix(in srgb, ${tone} 58%, #c9c4b6)` : tone,
                      opacity: added ? 0.78 : 1,
                    }}
                    className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-bold text-primary ring-1 ring-border"
                  >
                    {added && <Check className="mr-1 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />}
                    {icon ? (
                      <span className="mr-1.5" aria-hidden>
                        {icon}
                      </span>
                    ) : null}
                    {deck.name}
                  </button>
                );
              })}
            </div>
          </AddPanel>
        </div>
      )}

      <div className="mb-3 mt-5 flex items-center justify-center gap-2 text-primary">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <h2 className="text-base font-bold">{t("deck.createTitle")}</h2>
      </div>
      <div className="flex flex-col gap-2">
        <AddPanel
          id="ready"
          tone="var(--color-bg)"
          open={addOpen}
          setOpen={setAddOpen}
          icon={<BookOpen className="h-4 w-4" />}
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
          {premiumEnabled && premiumPreview && !premium && (
            <PremiumDeckPreview
              preview={premiumPreview}
              previewError={previewError}
              onBuy={() => {
                setPreviewError("");
                setSaveNote("");
                openPremium();
              }}
            />
          )}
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
            maxCards={customCardCap()}
            onLimit={() => showCardLimit(null)}
            onCreate={(deck) => {
              if (blockedByDeckLimit()) return;
              if ((deck.cards || []).length > customCardCap()) {
                showCardLimit(null);
                deck = { ...deck, cards: deck.cards.slice(0, customCardCap()) };
              }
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
      <AddPanel
        id="account"
        tone="var(--color-surface-muted)"
        open={addOpen}
        setOpen={setAddOpen}
        icon={<UserRound className="h-4 w-4" />}
        label={email ? t("account.manage") : t("account.compact")}
        className="!rounded-2xl shadow-sm ring-1 ring-border"
      >
        <AccountBox bare />
      </AddPanel>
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
                  src={thumbSrc(card.src, 240)}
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
    let gone = false;
    const urls = [];
    (async () => {
      const next = [];
      for (const file of files) {
        const small = await downscaleImage(file, 160, 0.72);
        if (gone) return;
        const url = URL.createObjectURL(small);
        urls.push(url);
        next.push(url);
      }
      if (!gone) setPreviews(next);
    })();
    return () => {
      gone = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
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
          className={`flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl bg-[color-mix(in_srgb,var(--tone-blush)_52%,var(--color-surface))] px-4 py-5 text-sm font-bold text-primary active:opacity-90 ${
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

function AddPanel({ id, open, setOpen, icon, label, tone, className = "", children }) {
  const expanded = open === id;
  return (
    <div className={`paper rounded-xl text-primary ${className}`} style={{ "--paper": tone || "var(--color-surface)" }}>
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
