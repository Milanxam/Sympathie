import { useEffect, useMemo, useState } from "react";
import { Button, Screen } from "../components/ui.jsx";
import { httpBase } from "../net.js";

const TOKEN_KEY = "piko.owner";

const fieldClass =
  "w-full rounded-2xl bg-surface-muted px-4 py-2.5 text-[15px] font-medium text-primary outline-none ring-1 ring-border placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)]";

function formatWhen(unix) {
  if (!unix) return "—";
  try {
    return new Date(unix * 1000).toLocaleString();
  } catch {
    return "—";
  }
}

function starsLabel(n) {
  const stars = Math.max(0, Math.min(5, Number(n) || 0));
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}

async function ownerFetch(path, options = {}) {
  const res = await fetch(`${httpBase()}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "request");
    err.code = data.error;
    err.status = res.status;
    throw err;
  }
  return data;
}

export default function OwnerDashboard() {
  const [secret, setSecret] = useState("");
  const [token, setToken] = useState(() => {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Piko owner dashboard";
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex, nofollow");
  }, []);

  async function load(nextToken = token) {
    if (!nextToken) return;
    setBusy(true);
    setError("");
    try {
      const next = await ownerFetch("/owner/data", {
        headers: { Authorization: `Bearer ${nextToken}` },
      });
      setData(next);
      setToken(nextToken);
    } catch (err) {
      setData(null);
      setToken("");
      try {
        sessionStorage.removeItem(TOKEN_KEY);
      } catch {
        /* ignore */
      }
      if (err.code === "dashboard_closed") {
        setError("The dashboard stays closed until OWNER_DASHBOARD_SECRET is set on the server.");
      } else {
        setError("That secret did not work.");
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (token) load(token);
    // Load once when a saved owner session is present.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function login(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const issued = await ownerFetch("/owner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: secret.trim() }),
      });
      try {
        sessionStorage.setItem(TOKEN_KEY, issued.token);
      } catch {
        /* ignore */
      }
      setSecret("");
      await load(issued.token);
    } catch (err) {
      if (err.code === "dashboard_closed") {
        setError("The dashboard stays closed until OWNER_DASHBOARD_SECRET is set on the server.");
      } else if (err.code === "rate_limited") {
        setError("Too many tries. Wait a minute and try again.");
      } else {
        setError("That secret did not work.");
      }
      setBusy(false);
    }
  }

  async function logout() {
    const current = token;
    setToken("");
    setData(null);
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    if (current) {
      try {
        await ownerFetch("/owner/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${current}` },
        });
      } catch {
        /* ignore */
      }
    }
  }

  const stats = useMemo(() => {
    if (!data) return [];
    return [
      { label: "Accounts", value: data.userCount ?? 0 },
      { label: "Pro", value: data.proCount ?? 0 },
      { label: "Reviews", value: data.reviewCount ?? 0 },
      { label: "Average stars", value: Number(data.averageStars || 0).toFixed(1) },
    ];
  }, [data]);

  return (
    <Screen wide>
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col py-4 sm:py-6">
        <p className="piko-text text-center text-3xl text-primary">Piko</p>
        <h1 className="mt-2 text-center text-2xl font-black text-primary">Owner dashboard</h1>
        <p className="mt-1 text-center text-sm text-muted">
          Private. This page is not linked from the game.
        </p>

        {!data ? (
          <form
            onSubmit={login}
            className="mx-auto mt-6 w-full max-w-md rounded-3xl bg-surface p-5 shadow-md ring-1 ring-border"
          >
            <label className="mb-1.5 block text-sm font-semibold text-primary" htmlFor="owner-secret">
              Owner secret
            </label>
            <input
              id="owner-secret"
              type="password"
              autoComplete="current-password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              className={fieldClass}
              required
            />
            {error && (
              <p role="alert" className="mt-3 text-center text-sm font-semibold text-[var(--color-danger)]">
                {error}
              </p>
            )}
            <div className="mt-4">
              <Button type="submit" disabled={busy || !secret.trim()}>
                Open dashboard
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((item) => (
                <div key={item.label} className="rounded-3xl bg-surface p-4 shadow-sm ring-1 ring-border">
                  <p className="text-sm font-semibold text-muted">{item.label}</p>
                  <p className="mt-1 text-3xl font-black text-primary">{item.value}</p>
                </div>
              ))}
            </div>

            <section className="rounded-3xl bg-surface p-4 shadow-sm ring-1 ring-border sm:p-5">
              <h2 className="text-lg font-black text-primary">Reviews</h2>
              {(data.reviews || []).length === 0 ? (
                <p className="mt-2 text-sm text-muted">No reviews yet.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {(data.reviews || []).map((review, index) => (
                    <li key={`${review.createdAt}-${index}`} className="rounded-2xl bg-surface-muted px-3 py-3 ring-1 ring-border">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-bold text-primary" aria-label={`${review.stars} stars`}>
                          {starsLabel(review.stars)}
                        </p>
                        <p className="text-xs text-faint">{formatWhen(review.createdAt)}</p>
                      </div>
                      {review.note ? <p className="mt-1 text-sm text-soft">{review.note}</p> : null}
                      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">
                        {review.source === "leave" ? "After leaving" : "Footer"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-3xl bg-surface p-4 shadow-sm ring-1 ring-border sm:p-5">
              <h2 className="text-lg font-black text-primary">Users</h2>
              {(data.users || []).length === 0 ? (
                <p className="mt-2 text-sm text-muted">No accounts yet.</p>
              ) : (
                <>
                  <div className="mt-3 hidden overflow-x-auto sm:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-muted">
                          <th className="pb-2 pr-3 font-semibold">Email</th>
                          <th className="pb-2 pr-3 font-semibold">Created</th>
                          <th className="pb-2 font-semibold">Pro</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.users || []).map((user) => (
                          <tr key={user.email} className="border-t border-theme">
                            <td className="py-2.5 pr-3 font-semibold text-primary">{user.email}</td>
                            <td className="py-2.5 pr-3 text-soft">{formatWhen(user.createdAt)}</td>
                            <td className="py-2.5 text-soft">
                              {user.lifetime ? "Lifetime Pro" : user.pro ? "Pro" : "Free"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="mt-3 flex flex-col gap-2 sm:hidden">
                    {(data.users || []).map((user) => (
                      <li key={user.email} className="rounded-2xl bg-surface-muted px-3 py-3 ring-1 ring-border">
                        <p className="break-all font-semibold text-primary">{user.email}</p>
                        <p className="mt-1 text-sm text-soft">{formatWhen(user.createdAt)}</p>
                        <p className="mt-1 text-sm font-semibold text-primary">
                          {user.lifetime ? "Lifetime Pro" : user.pro ? "Pro" : "Free"}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className="rounded-3xl bg-surface p-4 shadow-sm ring-1 ring-border sm:p-5">
              <h2 className="text-lg font-black text-primary">Used promo codes</h2>
              {(data.promos || []).length === 0 ? (
                <p className="mt-2 text-sm text-muted">No promo codes have been used yet.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {(data.promos || []).map((promo) => (
                    <li key={promo.code} className="rounded-2xl bg-surface-muted px-3 py-3 ring-1 ring-border">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-black tracking-wide text-primary">{promo.code}</p>
                        <p className="text-sm font-semibold text-muted">
                          {promo.uses} {promo.uses === 1 ? "use" : "uses"}
                          {promo.kind ? ` · ${promo.kind}` : ""}
                        </p>
                      </div>
                      <ul className="mt-2 flex flex-col gap-1">
                        {(promo.accounts || []).map((account, index) => (
                          <li key={`${promo.code}-${index}`} className="text-sm text-soft">
                            {account.email || "Account removed"} · {formatWhen(account.createdAt)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" onClick={() => load()} disabled={busy}>
                Refresh
              </Button>
              <Button variant="ghost" onClick={logout}>
                Sign out
              </Button>
            </div>
          </div>
        )}
      </div>
    </Screen>
  );
}
