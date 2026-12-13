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
import { loadDeckLibrary, saveDeckLibrary, withAnimalsOnly } from "../decks.js";
import { useI18n } from "../i18n.js";
import { joinUrl } from "../net.js";

export default function Lobby({
  state,
  myId,
  isHost,
  code,
  nextRound,
  setDecks,
  onLeave,
}) {
  const { t, lang } = useI18n();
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
    const lib = withAnimalsOnly(existing || saved?.decks, lang);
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

  const playableDecks = (decks || []).filter((d) => d.cards.length >= 5);
  const canStart = isHost && players.length >= 2 && playableDecks.length > 0;

  const startHint =
    players.length < 2 ? t("lobby.needPlayers") : t("lobby.needDeck");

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

      <div className="mb-4 flex shrink-0 items-center justify-between">
        <Brand small />
        <button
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
        <p className="text-4xl font-black tracking-[0.25em] text-accent sm:text-5xl">
          {code}
        </p>
        <button
          onClick={copyCode}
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
            {t("lobby.players")} <span className="text-faint">({players.length})</span>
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
        {isHost && decks && (
          <DeckManager
            decks={decks}
            activeDeckId={activeDeckId}
            onChange={handleDecksChange}
            onZoom={setEnlarged}
          />
        )}
      </div>
      </div>
    </Screen>
  );
}
