import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "./net.js";

// useGame owns the single WebSocket connection for a session and exposes the
// latest server state plus typed senders. The UI is a pure function of `state`
// and `myId`; this hook never computes scores or consensus.
//
// Connection states: "connecting" | "open" | "reconnecting" | "closed".
// The player id is stable across reconnects so a dropped socket (locked phone,
// switched app) does not look like a brand-new person.
const HEARTBEAT_MS = 6000;
const STALE_MS = 20000;

export function useGame(code, name, playerId) {
  const [state, setState] = useState(null);
  const [myId, setMyId] = useState(playerId || null);
  const [hostId, setHostId] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [roomFull, setRoomFull] = useState(0);

  const wsRef = useRef(null);
  const attemptRef = useRef(0);
  const closedRef = useRef(false);
  const reconnectTimer = useRef(null);
  const genRef = useRef(0);
  const lastMsgRef = useRef(0);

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
      try {
        const token = localStorage.getItem("sympathie.auth");
        if (token) ws.send(JSON.stringify({ type: "identify", token }));
      } catch {
        /* join still works without an account */
      }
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
      } else if (msg.type === "full") {
        setRoomFull(Number(msg.limit) || 6);
      } else if (msg.type === "state") {
        setRoomFull(0);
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
    // A phone that slept can hold a socket that looks open but is dead, which
    // is how a result would only appear after a manual refresh. Ask for the
    // state regularly and rebuild the connection when nothing comes back.
    function forceReconnect() {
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
      if (closedRef.current || document.visibilityState === "hidden") return;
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
      if (closedRef.current || document.visibilityState === "hidden") return;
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
      // Give the leave message a moment to land before the socket closes.
      // Closing immediately can look like a dropped connection, and the seat
      // would stay on the ranking.
      window.setTimeout(() => {
        try {
          ws.close();
        } catch {
          /* noop */
        }
      }, 80);
      return;
    }
    try {
      ws?.close();
    } catch {
      /* noop */
    }
  }, []);

  const startRound = useCallback(
    (prompt, cards, deckId) => send({ type: "startRound", prompt, cards, deckId }),
    [send]
  );
  const lockIn = useCallback((order) => send({ type: "lockIn", order }), [send]);
  const nextRound = useCallback(() => send({ type: "nextRound" }), [send]);
  const returnToLobby = useCallback(() => send({ type: "returnToLobby" }), [send]);
  const endGame = useCallback(() => send({ type: "endGame" }), [send]);
  const callOut = useCallback(
    (cardId, owner) => send({ type: "callOut", cardId, owner }),
    [send]
  );
  const resolveCallout = useCallback((callId) => send({ type: "resolveCallout", callId }), [send]);
  const claimHost = useCallback(() => send({ type: "claimHost" }), [send]);
  const skipRound = useCallback(() => send({ type: "skipRound" }), [send]);
  const setDecks = useCallback(
    (decks, deckId) => send({ type: "setDecks", decks, deckId }),
    [send]
  );
  const setMode = useCallback((mode) => send({ type: "setMode", mode }), [send]);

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
    roomFull,
    identify: () => {
      try {
        const token = localStorage.getItem("sympathie.auth");
        if (token) send({ type: "identify", token });
      } catch {
        /* the room stays on the free limit */
      }
    },
    startRound,
    lockIn,
    nextRound,
    returnToLobby,
    endGame,
    claimHost,
    skipRound,
    callOut,
    resolveCallout,
    setDecks,
    setMode,
    leave,
  };
}
