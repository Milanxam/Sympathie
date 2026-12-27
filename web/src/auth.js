import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { httpBase } from "./net.js";
import { guestRatingPromptShown, markGuestRatingPromptShown } from "./ratingPrompt.js";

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
  const [premium, setPremium] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [deckLimit, setDeckLimit] = useState(3);
  const [playerLimit, setPlayerLimit] = useState(6);
  const [cardLimit, setCardLimit] = useState(100);
  const [ratingPromptShown, setRatingPromptShown] = useState(false);
  const [ready, setReady] = useState(false);

  const applyAccount = useCallback((data) => {
    setEmail(data?.email || "");
    setPremium(Boolean(data?.premium));
    setCanManage(Boolean(data?.canManage));
    setDeckLimit(Number(data?.deckLimit) || (data?.premium ? 30 : 3));
    setPlayerLimit(Number(data?.playerLimit) || (data?.premium ? 16 : 6));
    setCardLimit(Number(data?.cardLimit) || (data?.premium ? 250 : 100));
    setRatingPromptShown(Boolean(data?.ratingPromptShown));
  }, []);

  const refresh = useCallback(async () => {
    const data = await authFetch("/auth/me");
    applyAccount(data);
    return data;
  }, [applyAccount]);

  useEffect(() => {
    let gone = false;
    authFetch("/auth/me")
      .then((data) => {
        if (!gone) applyAccount(data);
      })
      .catch(() => {
        if (!gone) applyAccount(null);
      })
      .finally(() => {
        if (!gone) setReady(true);
      });
    return () => {
      gone = true;
    };
  }, [applyAccount]);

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
    await refresh();
    return data;
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await authFetch("/auth/logout", { method: "POST" });
    } catch {
      /* still drop the local token */
    }
    localStorage.removeItem(TOKEN_KEY);
    applyAccount(null);
  }, [applyAccount]);

  const deleteAccount = useCallback(async () => {
    await authFetch("/auth/delete", { method: "POST" });
    localStorage.removeItem(TOKEN_KEY);
    applyAccount(null);
  }, [applyAccount]);

  const startCheckout = useCallback(async (interval = "month", code = "") => {
    const plan = interval === "year" ? "year" : "month";
    const body = { interval: plan };
    if (String(code || "").trim()) body.code = String(code).trim();
    return authFetch("/billing/checkout", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }, []);

  const applyPromo = useCallback(async (code) => {
    return authFetch("/billing/promo", {
      method: "POST",
      body: JSON.stringify({ code: String(code || "").trim() }),
    });
  }, []);

  const openPortal = useCallback(async () => {
    return authFetch("/billing/portal", { method: "POST", body: "{}" });
  }, []);

  const confirmCheckout = useCallback(
    async (sessionId) => {
      const data = await authFetch("/billing/confirm", {
        method: "POST",
        body: JSON.stringify({ sessionId }),
      });
      await refresh();
      return data;
    },
    [refresh]
  );

  const markRatingPromptShown = useCallback(async () => {
    markGuestRatingPromptShown();
    setRatingPromptShown(true);
    if (!email) return;
    try {
      await authFetch("/rating/seen", { method: "POST", body: "{}" });
    } catch {
      /* local flag still stops a second automatic prompt on this device */
    }
  }, [email]);

  useEffect(() => {
    if (!ready || !email || ratingPromptShown) return;
    if (!guestRatingPromptShown()) return;
    markRatingPromptShown();
  }, [ready, email, ratingPromptShown, markRatingPromptShown]);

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
    (id) => authFetch(`/library/${encodeURIComponent(id)}`, { method: "DELETE" }),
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
      premium,
      canManage,
      deckLimit,
      playerLimit,
      cardLimit,
      ratingPromptShown,
      ready,
      requestCode,
      verify,
      logout,
      deleteAccount,
      refresh,
      startCheckout,
      applyPromo,
      openPortal,
      confirmCheckout,
      listDecks,
      saveDeck,
      deleteDeck,
      shareDeck,
      unshareDeck,
      markRatingPromptShown,
    }),
    [email, premium, canManage, deckLimit, playerLimit, cardLimit, ratingPromptShown, ready, requestCode, verify, logout, deleteAccount, refresh, startCheckout, applyPromo, openPortal, confirmCheckout, listDecks, saveDeck, deleteDeck, shareDeck, unshareDeck, markRatingPromptShown]
  );

  return createElement(AuthContext.Provider, { value }, children);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
