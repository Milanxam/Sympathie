import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, LogIn, UserRound, X } from "lucide-react";
import { Screen, Button, Spinner } from "../components/ui.jsx";
import AccountBox from "../components/AccountBox.jsx";
import { useAuth } from "../auth.js";
import { useI18n } from "../i18n.js";
import { wakeBackend } from "../net.js";

const fieldClass =
  "w-full rounded-2xl bg-surface-muted px-4 py-2.5 text-left text-[15px] font-medium text-primary outline-none ring-1 ring-border placeholder:text-left placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)] short:py-2";

const labelClass = "mb-1.5 block text-left text-base font-semibold text-primary short:mb-1";

const compactButton = "!min-h-11 !py-2 !text-sm";

function randomCode() {
  let out = "";
  for (let i = 0; i < 4; i += 1) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

// Signing in is a button that opens a small sheet, so the home screen keeps
// only the name and the two game buttons.
function AccountEntry() {
  const { t } = useI18n();
  const { email } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (email) setOpen(false);
  }, [email]);

  if (email) return <AccountBox quiet />;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className={compactButton}>
        <UserRound className="h-5 w-5" /> {t("account.open")}
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-4 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("account.close")}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-primary ring-1 ring-border"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <AccountBox />
          </div>
        </div>
      )}
    </>
  );
}

// One centered column on every size: language, art, title, then the form
// stacked underneath — no side-by-side layout on tablet or desktop.
// `previousRoom` keeps Host on the home screen and prefills Join with that code.
// Only a ?join= invite opens the code form immediately.
export default function Home({
  onStart,
  initialCode = "",
  initialName = "",
  previousRoom = null,
}) {
  const { t, lang, setLang } = useI18n();
  const [mode, setMode] = useState(initialCode ? "join" : null);
  const [name, setName] = useState(initialName || previousRoom?.name || "");
  const [code, setCode] = useState(initialCode || "");
  const [artReady, setArtReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const artRef = useRef(null);
  const wakeAbortRef = useRef(null);

  // The page and its illustration appear together: nothing shows until the
  // picture has loaded, with a short fallback so a slow image never blocks it.
  useEffect(() => {
    if (artRef.current?.complete) setArtReady(true);
    const timer = setTimeout(() => setArtReady(true), 1500);
    return () => {
      clearTimeout(timer);
      wakeAbortRef.current?.abort();
    };
  }, []);

  const trimmedName = name.trim();

  async function beginGame(next) {
    if (starting) return;
    setStartError("");
    setStarting(true);
    const ctrl = new AbortController();
    wakeAbortRef.current?.abort();
    wakeAbortRef.current = ctrl;
    const ok = await wakeBackend({ timeoutMs: 90000, signal: ctrl.signal });
    if (ctrl.signal.aborted) return;
    if (!ok) {
      setStarting(false);
      setStartError(t("home.serverUnavailable"));
      return;
    }
    onStart(next);
  }

  function handleHost() {
    if (!trimmedName || starting) return;
    beginGame({ code: randomCode(), name: trimmedName, fresh: true });
  }

  function handleJoin() {
    const c = code.trim();
    if (!trimmedName || starting || !/^[0-9]{4}$/.test(c)) return;
    beginGame({ code: c, name: trimmedName });
  }

  return (
    <Screen fit wide>
      <div
        className={`mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col items-center justify-center gap-4 pb-3 transition-opacity duration-300 short:gap-2 sm:max-w-lg lg:max-w-xl ${
          artReady ? "opacity-100" : "opacity-0"
        }`}
      >
        <section className="flex w-full min-h-0 shrink flex-col items-center justify-center text-center">
          <div
            className="mb-2 flex shrink-0 justify-center gap-2"
            role="group"
            aria-label={t("home.langLabel")}
          >
            {[
              ["de", "Deutsch"],
              ["en", "English"],
            ].map(([key, label]) => {
              const active = lang === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLang(key)}
                  className={`min-h-10 rounded-full px-4 py-1.5 text-sm font-bold ring-1 ${
                    active
                      ? "bg-surface text-primary ring-[var(--color-accent-text)]"
                      : "bg-surface-muted text-soft ring-border"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex min-h-0 w-full shrink justify-center py-2 sm:py-3">
            <img
              ref={artRef}
              src="/home-mark.webp"
              alt=""
              onLoad={() => setArtReady(true)}
              onError={() => setArtReady(true)}
              decoding="async"
              className="h-auto min-h-0 w-full max-w-sm shrink object-contain max-h-[28dvh] sm:max-h-[32dvh] lg:max-h-[36dvh]"
            />
          </div>

          <h1 className="mt-1 shrink-0 text-3xl font-bold tracking-tight text-primary short:text-2xl">
            Sympathie
          </h1>
          <p className="mx-auto mt-1.5 max-w-xs shrink-0 text-balance text-[15px] leading-snug text-muted short:text-[13px]">
            {t("home.tagline")}
          </p>
          <p className="mt-1.5 shrink-0 text-sm font-semibold text-soft tiny:hidden">
            {t("home.taglineAccent")}
          </p>
        </section>

        <section className="flex w-full shrink-0 flex-col gap-2.5 px-3 short:gap-2 sm:max-w-md sm:px-0">
          <label className="block">
            <span className={labelClass}>{t("home.name")}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={16}
              placeholder={t("home.namePlaceholder")}
              autoComplete="nickname"
              enterKeyHint="go"
              className={fieldClass}
            />
          </label>

          {mode === "join" ? (
            <>
              <label className="block">
                <span className={labelClass}>{t("home.code")}</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="0000"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  enterKeyHint="go"
                  className={`${fieldClass} text-center text-2xl font-black tracking-[0.35em] placeholder:text-center`}
                />
              </label>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMode(null);
                    setCode("");
                  }}
                  aria-label={t("home.back")}
                  className={`!w-auto shrink-0 !px-5 ${compactButton}`}
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                <Button
                  onClick={handleJoin}
                  disabled={!trimmedName || starting || code.trim().length !== 4}
                  className={compactButton}
                >
                  {starting ? (
                    <>
                      <Spinner /> {t("home.wakingServer")}
                    </>
                  ) : (
                    <>
                      {t("home.joinSubmit")} <ArrowRight className="h-5 w-5" />
                    </>
                  )}
                </Button>
              </div>
              {startError && (
                <p className="text-center text-sm font-medium text-muted">{startError}</p>
              )}
            </>
          ) : (
            <>
              <Button
                onClick={handleHost}
                disabled={!trimmedName || starting}
                className={compactButton}
              >
                {starting ? <Spinner /> : <Plus className="h-5 w-5" />}{" "}
                {starting ? t("home.wakingServer") : t("home.host")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setCode(previousRoom?.code || "");
                  setMode("join");
                }}
                disabled={starting}
                className={compactButton}
              >
                <LogIn className="h-5 w-5" /> {t("home.join")}
              </Button>
              {startError && (
                <p className="text-center text-sm font-medium text-muted">{startError}</p>
              )}
              <AccountEntry />
            </>
          )}
        </section>
      </div>
    </Screen>
  );
}
