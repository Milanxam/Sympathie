import { AnimatePresence, motion } from "framer-motion";
import { useGame } from "./useGame.js";
import { useI18n } from "./i18n.js";
import { Screen, Brand, ConnectionBadge, Spinner, TonesProvider } from "./components/ui.jsx";
import Lobby from "./screens/Lobby.jsx";
import PromptScreen from "./screens/PromptScreen.jsx";
import Ranking from "./screens/Ranking.jsx";
import Reveal from "./screens/Reveal.jsx";
import GameOver from "./screens/GameOver.jsx";

// Game owns the websocket session and renders the screen for the current phase.
// Every screen is a pure function of `state` + `myId`.
export default function Game({ code, name, playerId, onLeave }) {
  const { t } = useI18n();
  const game = useGame(code, name, playerId);
  const { state, status } = game;

  function handleLeave() {
    game.leave();
    onLeave();
  }

  if (!state) {
    return (
      <>
        <ConnectionBadge status={status} />
        <Screen>
          <div className="flex flex-1 flex-col items-center justify-center gap-4">
            <Brand />
            <p className="flex items-center gap-2 text-muted">
              <Spinner />
              {t("game.joining", { code })}
            </p>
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

  return (
    <TonesProvider players={state.players}>
      <ConnectionBadge status={status} />
      <AnimatePresence mode="wait">
        <motion.div
          key={state.phase}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        >
          {screen}
        </motion.div>
      </AnimatePresence>
    </TonesProvider>
  );
}
