import { useEffect, useRef, useState } from "react";
import { Check, Copy, Crown, LogOut, Play, Users } from "lucide-react";
import {
  Screen,
  Brand,
  Button,
  Avatar,
  Pill,
  Lightbox,
  usePlayerTones,
} from "../components/ui.jsx";
import DeckManager from "../components/DeckManager.jsx";
import JoinQR from "../components/JoinQR.jsx";
import {
  PEOPLE_DECK_ID,
  deckPlayable,
  loadDeckLibrary,
  localizeLibrary,
  peopleDeckFromPlayers,
  saveDeckLibrary,
} from "../decks.js";
import { useI18n } from "../i18n.js";
import { useAuth } from "../auth.js";
import { joinUrl } from "../net.js";

export default function Lobby({
  state,
  myId,
  isHost,
  code,
  nextRound,
  setDecks,
  setMode,
  onLeave,
}) {
  const { t, lang } = useI18n();
  const { premium } = useAuth();
  const [copied, setCopied] = useState(false);
  const [enlarged, setEnlarged] = useState(null);
  const players = state.players || [];
  const tones = usePlayerTones();

  const [decks, setLocalDecks] = useState(null);
  const [activeDeckId, setActiveDeckId] = useState("");
  const seeded = useRef(false);

  useEffect(() => {
    if (!isHost || seeded.current) return;
    seeded.current = true;
    const existing = state.decks && state.decks.length ? state.decks : null;
    const saved = loadDeckLibrary();
    const lib = localizeLibrary(existing || saved?.decks, lang);
    const preferred = existing ? state.activeDeckId : saved?.activeDeckId;
    const active = preferred && lib.some((d) => d.id === preferred) ? preferred : lib[0]?.id || "";
    setLocalDecks(lib);
    setActiveDeckId(active);
    saveDeckLibrary(lib, active);
    setDecks(lib, active);
  }, [isHost, state.decks, state.activeDeckId, setDecks, lang]);

  function handleDecksChange(nextDecks, nextActive) {
    setLocalDecks(nextDecks);
    setActiveDeckId(nextActive);
    saveDeckLibrary(nextDecks, nextActive);
    setDecks(nextDecks, nextActive);
  }

  useEffect(() => {
    if (!isHost || !decks) return;
    setDecks(decks, activeDeckId);
    // Resend the library after Premium changes, so the room uses the new card limit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premium]);

  useEffect(() => {
    if (!isHost || !decks) return;
    const idx = decks.findIndex((d) => d.id === PEOPLE_DECK_ID);
    if (idx < 0) return;
    const nextDeck = peopleDeckFromPlayers(players, lang);
    const current = decks[idx];
    const same =
      current.name === nextDeck.name &&
      current.prompt === nextDeck.prompt &&
      current.cards.length === nextDeck.cards.length &&
      current.cards.every((c, i) => c.id === nextDeck.cards[i].id && c.label === nextDeck.cards[i].label);
    if (same) return;
    const next = decks.map((d, i) => (i === idx ? nextDeck : d));
    handleDecksChange(next, activeDeckId);
    // Refresh the optional people deck whenever someone joins, leaves, or renames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, decks, players, lang, activeDeckId]);

  function copyCode() {
    const done = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(code).then(done).catch(fallback);
      return;
    }
    fallback();
    function fallback() {
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        if (document.execCommand("copy")) done();
        document.body.removeChild(ta);
      } catch {
        /* noop */
      }
    }
  }

  const personal = state.mode === "personal";
  const playableDecks = (decks || []).filter((d) => deckPlayable(d));
  const peopleReady = players.length >= 2;
  const canStart = isHost && peopleReady && playableDecks.length > 0;

  const startHint =
    players.length < 2
      ? personal
        ? t("lobby.needPlayersPersonal")
        : t("lobby.needPlayers")
      : t("lobby.needDeck");

  const footer = isHost ? (
    <div>
      <Button onClick={nextRound} disabled={!canStart}>
        <Play className="h-5 w-5" /> {t("lobby.start")}
      </Button>
      {!canStart && (
        <p className="mt-2 text-center text-xs text-faint">{startHint}</p>
      )}
    </div>
  ) : (
    <p className="py-2 text-center text-sm text-muted">{t("lobby.waitHost")}</p>
  );

  return (
    <Screen footer={footer} wide>
      <Lightbox card={enlarged} onClose={() => setEnlarged(null)} />

      <div className="mb-4 flex shrink-0 items-center justify-between pl-9">
        <Brand small />
        <button
          type="button"
          onClick={onLeave}
          className="flex min-h-11 items-center gap-1 rounded-full bg-surface-muted px-3 py-2 text-xs font-semibold text-soft ring-1 ring-border"
        >
          <LogOut className="h-4 w-4" /> {t("lobby.leave")}
        </button>
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className="min-w-0">
      <div className="paper mb-4 shrink-0 rounded-2xl p-4 text-center">
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted">
          {t("lobby.code")}
        </p>
        <p className="text-4xl font-black tracking-[0.25em] text-accent sm:text-5xl" aria-label={`${t("lobby.code")} ${code}`}>
          {code}
        </p>
        <button
          type="button"
          onClick={copyCode}
          aria-live="polite"
          className="mx-auto mt-3 flex min-h-11 items-center gap-2 rounded-full bg-surface-muted px-4 py-2 text-sm font-semibold text-primary ring-1 ring-border"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-success" /> {t("lobby.copied")}
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" /> {t("lobby.copy")}
            </>
          )}
        </button>
        <JoinQR url={joinUrl(code)} code={code} />
      </div>

      <div className="pb-2">
        <div className="mb-3 flex items-center gap-2 text-soft">
          <Users className="h-5 w-5" />
          <h2 className="text-base font-bold">
            {t("lobby.players")}{" "}
            <span className="text-faint">
              ({players.length}
              {state.maxPlayers ? `/${state.maxPlayers}` : ""})
            </span>
          </h2>
        </div>

        <ul className="mb-4 flex flex-col gap-2">
          {players.map((p) => (
            <li
              key={p.id}
              style={{ "--paper": tones[p.id] }}
              className={`paper flex items-center gap-3 rounded-2xl px-4 py-3 ${
                p.connected === false ? "opacity-60" : ""
              }`}
            >
              <Avatar name={p.name} id={p.id} />
              <span className="flex-1 truncate font-semibold text-primary">
                {p.name}
                {p.id === myId && (
                  <span className="text-soft"> {t("lobby.you")}</span>
                )}
              </span>
              {p.connected === false && <Pill>{t("lobby.away")}</Pill>}
              {p.host && (
                <Pill tone="amber">
                  <Crown className="h-3.5 w-3.5" /> {t("lobby.host")}
                </Pill>
              )}
            </li>
          ))}
          {players.length === 0 && (
            <li className="rounded-2xl bg-surface px-4 py-6 text-center text-muted ring-1 ring-border">
              {t("lobby.waitingPlayers")}
            </li>
          )}
        </ul>

      </div>
      </div>
      <div className="min-w-0 pb-2">
        <div className="paper mb-4 rounded-2xl p-4">
          <p className="mb-2 text-center text-sm font-bold text-primary">{t("lobby.mode")}</p>
          {isHost ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!personal}
                onClick={() => setMode("classic")}
                className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold ring-1 ${
                  !personal
                    ? "bg-accent text-on-accent ring-[var(--color-accent-text)]"
                    : "bg-surface-muted text-soft ring-border"
                }`}
              >
                {t("lobby.modeClassic")}
              </button>
              <button
                type="button"
                aria-pressed={personal}
                onClick={() => setMode("personal")}
                className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold ring-1 ${
                  personal
                    ? "bg-accent text-on-accent ring-[var(--color-accent-text)]"
                    : "bg-surface-muted text-soft ring-border"
                }`}
              >
                {t("lobby.modePersonal")}
              </button>
            </div>
          ) : (
            <p className="text-center text-sm font-semibold text-primary">
              {personal ? t("lobby.modePersonal") : t("lobby.modeClassic")}
            </p>
          )}
          <p className="mt-2 text-center text-xs leading-relaxed text-muted">
            {personal ? t("lobby.modePersonalHint") : t("lobby.modeClassicHint")}
          </p>
        </div>
        {isHost && decks && (
          <DeckManager
            decks={decks}
            activeDeckId={activeDeckId}
            players={players}
            onChange={handleDecksChange}
            onZoom={setEnlarged}
          />
        )}
      </div>
      </div>
    </Screen>
  );
}
