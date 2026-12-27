import { lazy, Suspense, useEffect, useState } from "react";
import Home from "./screens/Home.jsx";
import { Screen, Spinner } from "./components/ui.jsx";
import { useI18n } from "./i18n.js";
import { useAuth } from "./auth.js";
import { useFeatures } from "./features.js";
import { usePremiumSheet } from "./premium.jsx";

// Game pulls in the lobby, ranking, and charts. Home stays in the first load.
const Game = lazy(() => import("./Game.jsx"));
const OwnerDashboard = lazy(() => import("./screens/OwnerDashboard.jsx"));

function isOwnerPath() {
  try {
    const path = (window.location.pathname || "/").replace(/\/+$/, "") || "/";
    return path === "/owner";
  } catch {
    return false;
  }
}

function warmGame() {
  import("./Game.jsx");
}

const STORAGE_KEY = "sympathie.session";
const PENDING_JOIN = "sympathie.pendingJoin";

function createPlayerId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

function readStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !/^[0-9]{4}$/.test(parsed.code || "")) return null;
    const name = String(parsed.name || "").trim().slice(0, 16);
    if (!name) return null;
    const playerId = /^[a-z0-9]{8,32}$/.test(parsed.playerId || "")
      ? parsed.playerId
      : createPlayerId();
    const session = { code: parsed.code, name, playerId };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    sessionStorage.removeItem(STORAGE_KEY);
    return session;
  } catch {
    return null;
  }
}

function peekJoinCode() {
  try {
    return (new URLSearchParams(window.location.search).get("join") || "")
      .replace(/\D/g, "")
      .slice(0, 4);
  } catch {
    return "";
  }
}

function stripJoinParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("join")) return;
    params.delete("join");
    const qs = params.toString();
    const next = window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash;
    window.history.replaceState({}, "", next);
  } catch {
    /* ignore */
  }
}

// Cold open never auto-enters a game (that showed a stuck "Joining room…" screen
// when the lobby was already gone). A ?join= invite still opens Home with the
// code filled. A saved session becomes a "previous room" offer on Home.
function bootstrap() {
  let join = peekJoinCode();
  if (join.length === 4) {
    try {
      sessionStorage.setItem(PENDING_JOIN, join);
    } catch {
      /* ignore */
    }
    stripJoinParam();
  } else {
    try {
      join = sessionStorage.getItem(PENDING_JOIN) || "";
    } catch {
      join = "";
    }
    if (!/^[0-9]{4}$/.test(join)) join = "";
  }

  const stored = readStoredSession();
  const playerId = stored?.playerId || "";

  if (join) {
    if (stored && stored.code === join) {
      try {
        sessionStorage.removeItem(PENDING_JOIN);
      } catch {
        /* ignore */
      }
    }
    return {
      session: null,
      initialCode: join,
      previousRoom: null,
      initialName: stored?.name || "",
      playerId,
    };
  }

  if (stored) {
    return {
      session: null,
      initialCode: stored.code,
      previousRoom: { code: stored.code, name: stored.name },
      initialName: stored.name,
      playerId,
    };
  }

  return { session: null, initialCode: "", previousRoom: null, initialName: "", playerId: "" };
}

export default function App() {
  const { t } = useI18n();
  const { ready, email, confirmCheckout } = useAuth();
  const { premiumEnabled } = useFeatures();
  const { showProUnlocked } = usePremiumSheet();
  const [premiumNote, setPremiumNote] = useState("");

  if (isOwnerPath()) {
    return (
      <Suspense
        fallback={
          <Screen>
            <div className="flex flex-1 flex-col items-center justify-center gap-3">
              <Spinner />
            </div>
          </Screen>
        }
      >
        <OwnerDashboard />
      </Suspense>
    );
  }

  useEffect(() => {
    if (!premiumEnabled || !ready || !email) return undefined;
    const sessionId = new URLSearchParams(window.location.search).get("premium_session") || "";
    if (!sessionId) return undefined;
    let gone = false;
    confirmCheckout(sessionId)
      .then(() => {
        if (!gone) showProUnlocked();
      })
      .catch(() => {
        if (!gone) setPremiumNote(t("premium.confirmFailed"));
      })
      .finally(() => {
        const params = new URLSearchParams(window.location.search);
        params.delete("premium_session");
        const qs = params.toString();
        window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
      });
    return () => {
      gone = true;
    };
  }, [premiumEnabled, ready, email, confirmCheckout, showProUnlocked, t]);
  const [boot] = useState(bootstrap);
  const [session, setSession] = useState(boot.session);
  const [initialCode] = useState(boot.initialCode);
  const [previousRoom, setPreviousRoom] = useState(boot.previousRoom);
  const [initialName] = useState(boot.initialName);
  const [playerId, setPlayerId] = useState(boot.playerId);

  useEffect(() => {
    const run = () => warmGame();
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(run, { timeout: 1800 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(run, 700);
    return () => window.clearTimeout(timer);
  }, []);

  function start(next) {
    // Hosting a new table gets a fresh player id so we never reuse a stale
    // identity from a dead lobby that the client still thinks is "ours".
    const reuse = !next.fresh && /^[a-z0-9]{8,32}$/.test(playerId);
    const id = reuse ? playerId : createPlayerId();
    const saved = {
      code: next.code,
      name: next.name.trim().slice(0, 16),
      playerId: id,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    try {
      sessionStorage.removeItem(PENDING_JOIN);
    } catch {
      /* ignore */
    }
    setPreviousRoom(null);
    setPlayerId(id);
    setSession(saved);
  }

  function leave() {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    try {
      sessionStorage.removeItem(PENDING_JOIN);
    } catch {
      /* ignore */
    }
    setPreviousRoom(null);
    setSession(null);
  }

  const skip = (
    <a href="#main" className="skip-link">
      {t("a11y.skip")}
    </a>
  );

  if (!session) {
    return (
      <>
        {skip}
        {premiumNote && (
          <p role="status" className="px-4 pt-3 text-center text-sm font-semibold text-primary">
            {premiumNote}
          </p>
        )}
        <Home
          key={previousRoom?.code || initialCode || "home"}
          onStart={start}
          initialCode={initialCode}
          initialName={initialName}
          previousRoom={previousRoom}
        />
      </>
    );
  }
  return (
    <>
      {skip}
      <Suspense
        fallback={
          <Screen>
            <div className="flex flex-1 flex-col items-center justify-center gap-3">
              <Spinner />
            </div>
          </Screen>
        }
      >
        <Game
          key={session.code + session.playerId}
          code={session.code}
          name={session.name}
          playerId={session.playerId}
          onLeave={leave}
        />
      </Suspense>
    </>
  );
}
