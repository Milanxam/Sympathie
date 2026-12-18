import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "./net.js";

// useGame owns the single WebSocket connection for a session and exposes the
// latest server state plus typed senders. The UI is a pure function of `state`
// and `myId`; this hook never computes scores or consensus.
//
// Connection states: "connecting" | "open" | "reconnecting" | "failed" | "closed".
// The player id is stable across reconnects so a dropped socket (locked phone,
// switched app) does not look like a brand-new person.
const HEARTBEAT_MS = 6000;
const STALE_MS = 20000;
const MAX_BACKOFF_MS = 20000;
// Stop hammering a sleeping/rate-limited API after this many closes without a
// successful state snapshot; the UI can offer an explicit Retry.
const MAX_CONNECT_ATTEMPTS = 8;

export function useGame(code, name, playerId) {
  const [state, setState] = useState(null);
  const [myId, setMyId] = useState(playerId || null);
  const [hostId, setHostId] = useState(null);
  const [status, setStatus] = useState("connecting");

  const wsRef = useRef(null);
  const attemptRef = useRef(0);
  const closedRef = useRef(false);
  const reconnectTimer = useRef(null);
  const genRef = useRef(0);
  const lastMsgRef = useRef(0);
  const gotStateRef = useRef(false);
  const failedRef = useRef(false);

  const connect = useCallback(() => {
    if (!code || !name || !playerId) return;
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    const current = wsRef.current;
    if (current && (current.readyState === WebSocket.OPEN || current.readyState === WebSocket.CONNECTING)) {
      return;
    }
    closedRef.current = false;
    const gen = ++genRef.current;

    const ws = new WebSocket(wsUrl(code, name, playerId));
    wsRef.current = ws;

    ws.onopen = () => {
      if (gen !== genRef.current) return;
      attemptRef.current = 0;
      lastMsgRef.current = Date.now();
      setStatus("open");
      ws.send(JSON.stringify({ type: "join", name }));
    };

    ws.onmessage = (e) => {
      if (gen !== genRef.current) return;
      lastMsgRef.current = Date.now();
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === "hello") {
        setMyId(msg.you);
        setHostId(msg.hostId);
      } else if (msg.type === "state") {
        gotStateRef.current = true;
        setState(msg.state);
      }
    };

    ws.onclose = () => {
      if (closedRef.current || gen !== genRef.current || failedRef.current) return;
      const attempt = attemptRef.current++;
      if (!gotStateRef.current && attempt + 1 >= MAX_CONNECT_ATTEMPTS) {
        failedRef.current = true;
        setStatus("failed");
        return;
      }
      // Slow backoff so free-tier rate limits and cold starts can recover.
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(attempt, 4)) + Math.random() * 400;
      setStatus("reconnecting");
      reconnectTimer.current = setTimeout(connect, delay);
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* noop */
      }
    };
  }, [code, name, playerId]);

  const retry = useCallback(() => {
    attemptRef.current = 0;
    gotStateRef.current = false;
    failedRef.current = false;
    setStatus("connecting");
    genRef.current += 1;
    const stale = wsRef.current;
    wsRef.current = null;
    try {
      stale?.close();
    } catch {
      /* noop */
    }
    connect();
  }, [connect]);

  useEffect(() => {
    connect();
    // A phone that slept can hold a socket that looks open but is dead, which
    // is how a result would only appear after a manual refresh. Ask for the
    // state regularly and rebuild the connection when nothing comes back.
    function forceReconnect() {
      if (failedRef.current) return;
      genRef.current += 1;
      const stale = wsRef.current;
      wsRef.current = null;
      try {
        stale?.close();
      } catch {
        /* noop */
      }
      connect();
    }
    function checkAlive() {
      if (failedRef.current) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastMsgRef.current > STALE_MS) {
        forceReconnect();
        return;
      }
      try {
        ws.send(JSON.stringify({ type: "sync" }));
      } catch {
        forceReconnect();
      }
    }
    function wake() {
      if (closedRef.current || failedRef.current || document.visibilityState === "hidden") return;
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        if (ws.readyState === WebSocket.OPEN) checkAlive();
        return;
      }
      connect();
    }
    function onVisible() {
      if (document.visibilityState === "visible") wake();
    }
    const beat = setInterval(() => {
      if (closedRef.current || failedRef.current || document.visibilityState === "hidden") return;
      checkAlive();
    }, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", wake);
    return () => {
      closedRef.current = true;
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", wake);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        try {
          ws.close();
        } catch {
          /* noop */
        }
      }
    };
  }, [connect]);

  const send = useCallback((obj) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }, []);

  const leave = useCallback(() => {
    closedRef.current = true;
    genRef.current += 1;
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "leave" }));
      } catch {
        /* noop */
      }
    }
    try {
      ws?.close();
    } catch {
      /* noop */
    }
  }, []);

  const startRound = useCallback(
    (prompt, cards) => send({ type: "startRound", prompt, cards }),
    [send]
  );
  const lockIn = useCallback((order) => send({ type: "lockIn", order }), [send]);
  const nextRound = useCallback(() => send({ type: "nextRound" }), [send]);
  const endGame = useCallback(() => send({ type: "endGame" }), [send]);
  const callOut = useCallback((cardId) => send({ type: "callOut", cardId }), [send]);
  const resolveCallout = useCallback((callId) => send({ type: "resolveCallout", callId }), [send]);
  const claimHost = useCallback(() => send({ type: "claimHost" }), [send]);
  const skipRound = useCallback(() => send({ type: "skipRound" }), [send]);
  const setDecks = useCallback(
    (decks, deckId) => send({ type: "setDecks", decks, deckId }),
    [send]
  );

  const effectiveHostId = state?.hostId ?? hostId;
  const isHost = myId != null && effectiveHostId != null && myId === effectiveHostId;

  const rankerId = state?.rankerId ?? null;
  const isRanker = myId != null && rankerId != null && myId === rankerId;

  return {
    state,
    myId,
    hostId,
    isHost,
    rankerId,
    isRanker,
    status,
    retry,
    startRound,
    lockIn,
    nextRound,
    endGame,
    claimHost,
    skipRound,
    callOut,
    resolveCallout,
    setDecks,
    leave,
  };
}
