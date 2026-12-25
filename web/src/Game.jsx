import { Component, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LogOut } from "lucide-react";
import { useGame } from "./useGame.js";
import { useAuth } from "./auth.js";
import { useI18n } from "./i18n.js";
import { Screen, Brand, Button, ConnectionBadge, Spinner, TonesProvider } from "./components/ui.jsx";
import Lobby from "./screens/Lobby.jsx";
import PromptScreen from "./screens/PromptScreen.jsx";
import Ranking from "./screens/Ranking.jsx";
import Reveal from "./screens/Reveal.jsx";
import GameOver from "./screens/GameOver.jsx";
import StarRating from "./components/StarRating.jsx";
import { markGuestRatingPromptShown, shouldShowFirstGameRating } from "./ratingPrompt.js";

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
  const { email, premium, ready, ratingPromptShown, markRatingPromptShown } = useAuth();
  const [joinSlow, setJoinSlow] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [rateAfterLeave, setRateAfterLeave] = useState(false);
  // Round whose results show has fully finished. The drumroll and the
  // card-by-card reveal do not count, and neither does the game merely ending.
  const revealedRound = useRef(0);
  const gameResultsFinished = useRef(false);
  const roundRef = useRef(0);
  // Keep the round current during render. The reveal screen reports that its
  // results are finished from a child effect, which runs before this screen's
  // effects.
  roundRef.current = state?.round || 0;

  useEffect(() => {
    if (state || roomFull) {
      setJoinSlow(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setJoinSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [state, roomFull]);

  useEffect(() => {
    // The game's results count as finished only after the last round's reveal
    // has fully played and the room is on the final results. Reaching that
    // screen does not open the rating prompt. Leaving does, and so does
    // leaving the lobby later in the same visit if the room is back there.
    if (
      state?.phase === "gameOver" &&
      revealedRound.current > 0 &&
      revealedRound.current === state.round
    ) {
      gameResultsFinished.current = true;
    }
  }, [state]);

  function markResultsFinished() {
    if (roundRef.current > 0) revealedRound.current = roundRef.current;
  }

  useEffect(() => {
    if (email) game.identify();
    // Re-check the host account after sign-in or a premium unlock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email, premium]);

  function handleLeave() {
    setConfirmExit(false);
    game.leave();
    const finishedThisGame =
      gameResultsFinished.current ||
      (state?.phase === "gameOver" &&
        revealedRound.current > 0 &&
        revealedRound.current === state.round);
    // Play again starts another round in the same room. Do not open the prompt
    // while that later drumroll or results reveal is still running.
    const revealStillRunning =
      state?.phase === "reveal" && revealedRound.current !== state.round;
    const resultsReady = finishedThisGame && !revealStillRunning;
    const firstGame =
      resultsReady &&
      shouldShowFirstGameRating({ email, ready, ratingPromptShown });
    if (firstGame) {
      markGuestRatingPromptShown();
      markRatingPromptShown();
      setRateAfterLeave(true);
      return;
    }
    onLeave();
  }

  function finishLeaveRating() {
    setRateAfterLeave(false);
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

  const shared = {
    ...game,
    code,
    onLeave: () => setConfirmExit(true),
    onResultsFinished: markResultsFinished,
  };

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
      {state.phase !== "lobby" && <ExitButton onClick={() => setConfirmExit(true)} />}
      {confirmExit && (
        <LeaveConfirm
          onCancel={() => setConfirmExit(false)}
          onConfirm={handleLeave}
        />
      )}
      {rateAfterLeave && <StarRating source="leave" onClose={finishLeaveRating} />}
      {state.phase !== "lobby" && <RoomCode code={code} />}
    </TonesProvider>
  );
}

// Small grey exit control, top left during a game and after it. The lobby
// keeps its own Leave button. Leaving waits for the confirmation popup so a
// stray tap does not drop the player.
function ExitButton({ onClick }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("game.exit")}
      className="fixed z-30 flex h-8 w-8 items-center justify-center rounded-full bg-surface/70 text-faint opacity-80 ring-1 ring-border"
      style={{
        top: "max(0.4rem, env(safe-area-inset-top))",
        left: "max(0.55rem, env(safe-area-inset-left))",
      }}
    >
      <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} />
    </button>
  );
}

function LeaveConfirm({ onCancel, onConfirm }) {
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

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-overlay p-4 sm:items-center"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-game-title"
        aria-describedby="leave-game-body"
        className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-lg ring-1 ring-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="leave-game-title" className="text-lg font-black text-primary">
          {t("game.exitConfirmTitle")}
        </h2>
        <p id="leave-game-body" className="mt-2 text-sm leading-relaxed text-muted">
          {t("game.exitConfirmBody")}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {t("game.exitCancel")}
          </Button>
          <Button variant="ghost" onClick={onConfirm}>
            <LogOut className="h-4 w-4" /> {t("game.exitConfirm")}
          </Button>
        </div>
      </div>
    </div>,
    document.body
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