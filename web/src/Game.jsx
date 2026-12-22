import { Component, useEffect, useState } from "react";
import { useGame } from "./useGame.js";
import { useAuth } from "./auth.js";
import { useI18n } from "./i18n.js";
import { Screen, Brand, ConnectionBadge, Spinner, TonesProvider } from "./components/ui.jsx";
import Lobby from "./screens/Lobby.jsx";
import PromptScreen from "./screens/PromptScreen.jsx";
import Ranking from "./screens/Ranking.jsx";
import Reveal from "./screens/Reveal.jsx";
import GameOver from "./screens/GameOver.jsx";

// A render error in one screen must never leave a blank page. The boundary is
// keyed by phase, so the next screen gets a clean start, and it can retry in
// place without a manual refresh.
class ScreenBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Screen failed to render", error);
    this.timer = setTimeout(() => this.setState({ failed: false }), 600);
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  render() {
    if (this.state.failed) {
      return (
        <Screen>
          <div className="flex flex-1 flex-col items-center justify-center gap-4">
            <Brand />
            <p className="flex items-center gap-2 text-muted">
              <Spinner />
            </p>
          </div>
        </Screen>
      );
    }
    return this.props.children;
  }
}

// Shown on every screen when the table could get stuck: the host went away, or
// the person whose turn it is has.
function HostNotice({ state, myId, isHost, claimHost, skipRound }) {
  const { t } = useI18n();
  const players = state.players || [];
  const host = players.find((p) => p.id === state.hostId);
  const me = players.find((p) => p.id === myId);
  const ranker = players.find((p) => p.id === state.rankerId);
  const midRound = state.phase === "prompt" || state.phase === "ranking";

  let content = null;
  if (me && host && host.connected === false && !isHost) {
    content = (
      <>
        <span>{t("host.away")}</span>
        <button type="button" onClick={claimHost} className="rounded-full bg-accent px-3 py-1 font-bold text-on-accent ring-1 ring-border">
          {t("host.claim")}
        </button>
      </>
    );
  } else if (isHost && midRound && ranker && ranker.connected === false) {
    content = (
      <>
        <span>{t("host.chooserAway", { name: ranker.name })}</span>
        <button type="button" onClick={skipRound} className="rounded-full bg-accent px-3 py-1 font-bold text-on-accent ring-1 ring-border">
          {t("host.skip")}
        </button>
      </>
    );
  }
  if (!content) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md flex-wrap items-center justify-center gap-2 rounded-2xl bg-surface px-4 py-2.5 text-sm font-semibold text-primary shadow-lg ring-1 ring-border">
      {content}
    </div>
  );
}

// Game owns the websocket session and renders the screen for the current phase.
// Every screen is a pure function of `state` + `myId`.
export default function Game({ code, name, playerId, onLeave }) {
  const { t } = useI18n();
  const game = useGame(code, name, playerId);
  const { state, status, roomFull } = game;
  const { email, premium } = useAuth();
  const [joinSlow, setJoinSlow] = useState(false);

  useEffect(() => {
    if (state || roomFull) {
      setJoinSlow(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setJoinSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [state, roomFull]);

  useEffect(() => {
    if (email) game.identify();
    // Re-check the host account after sign-in or a premium unlock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email, premium]);

  function handleLeave() {
    game.leave();
    onLeave();
  }

  if (roomFull) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
          <Brand />
          <p role="status" className="text-base font-semibold text-primary">
            {t("lobby.roomFull", { limit: roomFull })}
          </p>
          <button
            type="button"
            onClick={handleLeave}
            className="mt-2 min-h-11 rounded-2xl px-5 text-sm font-bold text-soft ring-1 ring-border"
          >
            {t("game.cancelJoin")}
          </button>
        </div>
      </Screen>
    );
  }

  if (!state) {
    return (
      <>
        <ConnectionBadge status={status} />
        <Screen>
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4">
            <Brand />
            <p role="status" className="flex items-center gap-2 text-muted">
              <Spinner />
              {t("game.joining", { code })}
            </p>
            {joinSlow && (
              <p role="status" className="max-w-xs text-center text-sm leading-relaxed text-muted">
                {t("game.joinSlow")}
              </p>
            )}
            <button
              type="button"
              onClick={handleLeave}
              className="mt-2 min-h-11 rounded-2xl px-5 text-sm font-bold text-soft ring-1 ring-border"
            >
              {t("game.cancelJoin")}
            </button>
          </div>
        </Screen>
      </>
    );
  }

  const shared = { ...game, code, onLeave: handleLeave };

  let screen;
  switch (state.phase) {
    case "lobby":
      screen = <Lobby {...shared} />;
      break;
    case "prompt":
      screen = <PromptScreen {...shared} />;
      break;
    case "ranking":
      screen = <Ranking {...shared} />;
      break;
    case "reveal":
      screen = <Reveal {...shared} />;
      break;
    case "gameOver":
      screen = <GameOver {...shared} />;
      break;
    default:
      screen = <Lobby {...shared} />;
  }

  // Enter-only transition: the new screen is mounted at once, so a stalled
  // exit animation can never hold the next screen back.
  return (
    <TonesProvider players={state.players}>
      <ConnectionBadge status={status} />
      <ScreenBoundary key={state.phase}>
        <div key={state.phase} className="anim-enter">{screen}</div>
      </ScreenBoundary>
      <HostNotice {...game} state={state} />
      {state.phase !== "lobby" && <RoomCode code={code} />}
    </TonesProvider>
  );
}

// Lobby already shows the code large. During play it stays in the corner,
// small enough not to cover the round, and clear of the notch.
function RoomCode({ code }) {
  const { t } = useI18n();
  return (
    <p
      className="pointer-events-none fixed z-30 rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-bold tracking-[0.16em] text-muted ring-1 ring-border"
      style={{
        top: "max(0.4rem, env(safe-area-inset-top))",
        right: "max(0.65rem, env(safe-area-inset-right))",
      }}
      aria-label={`${t("lobby.code")} ${code}`}
    >
      {code}
    </p>
  );
}