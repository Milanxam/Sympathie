import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { httpBase } from "./net.js";

const TOKEN_KEY = "sympathie.auth";

function authHeader() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function authFetch(path, options = {}) {
  const headers = { ...authHeader(), ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${httpBase()}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  }
  if (!res.ok) {
    const err = new Error(data.error || "request failed");
    err.code = data.error || "request_failed";
    err.status = res.status;
    throw err;
  }
  return data;
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let gone = false;
    authFetch("/auth/me")
      .then((data) => {
        if (!gone) setEmail(data.email || "");
      })
      .catch(() => {
        if (!gone) setEmail("");
      })
      .finally(() => {
        if (!gone) setReady(true);
      });
    return () => {
      gone = true;
    };
  }, []);

  const requestCode = useCallback(async (address) => {
    return authFetch("/auth/request", {
      method: "POST",
      body: JSON.stringify({ email: address }),
    });
  }, []);

  const verify = useCallback(async (address, code) => {
    const data = await authFetch("/auth/verify", {
      method: "POST",
      body: JSON.stringify({ email: address, code }),
    });
    localStorage.setItem(TOKEN_KEY, data.token);
    setEmail(data.email);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authFetch("/auth/logout", { method: "POST" });
    } catch {
      /* still drop the local token */
    }
    localStorage.removeItem(TOKEN_KEY);
    setEmail("");
  }, []);

  const deleteAccount = useCallback(async () => {
    await authFetch("/auth/delete", { method: "POST" });
    localStorage.removeItem(TOKEN_KEY);
    setEmail("");
  }, []);

  const listDecks = useCallback(() => authFetch("/library"), []);
  const saveDeck = useCallback(
    (deck) =>
      authFetch("/library", {
        method: "POST",
        body: JSON.stringify({
          id: deck.id || "",
          name: deck.name,
          prompt: deck.prompt || "",
          cards: deck.cards,
        }),
      }),
    []
  );
  const deleteDeck = useCallback(
    (id) => authFetch(`/library/${id}`, { method: "DELETE" }),
    []
  );
  const shareDeck = useCallback(
    (id, address) =>
      authFetch(`/library/${id}/share`, {
        method: "POST",
        body: JSON.stringify({ email: address }),
      }),
    []
  );
  const unshareDeck = useCallback(
    (id, address) =>
      authFetch(`/library/${id}/share`, {
        method: "DELETE",
        body: JSON.stringify({ email: address }),
      }),
    []
  );

  const value = useMemo(
    () => ({
      email,
      ready,
      requestCode,
      verify,
      logout,
      deleteAccount,
      listDecks,
      saveDeck,
      deleteDeck,
      shareDeck,
      unshareDeck,
    }),
    [email, ready, requestCode, verify, logout, deleteAccount, listDecks, saveDeck, deleteDeck, shareDeck, unshareDeck]
  );

  return createElement(AuthContext.Provider, { value }, children);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
