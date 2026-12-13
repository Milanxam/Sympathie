import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "./net.js";

// useGame owns the single WebSocket connection for a session and exposes the
// latest server state plus typed senders. The UI is a pure function of `state`
// and `myId`; this hook never computes scores or consensus.
//
// Connection states: "connecting" | "open" | "reconnecting" | "closed".
// The player id is stable across reconnects so a dropped socket (locked phone,
// switched app) does not look like a brand-new person.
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
      setStatus("open");
      ws.send(JSON.stringify({ type: "join", name }));
    };

    ws.onmessage = (e) => {
      if (gen !== genRef.current) return;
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
        setState(msg.state);
      }
    };

    ws.onclose = () => {
      if (closedRef.current || gen !== genRef.current) return;
      const attempt = attemptRef.current++;
      const delay = Math.min(5000, 500 * 2 ** attempt) + Math.random() * 250;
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

  useEffect(() => {
    connect();
    function wake() {
      if (closedRef.current || document.visibilityState === "hidden") return;
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      connect();
    }
    function onVisible() {
      if (document.visibilityState === "visible") wake();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", wake);
    return () => {
      closedRef.current = true;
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
    startRound,
    lockIn,
    nextRound,
    endGame,
    setDecks,
    leave,
  };
}
