import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, LogIn, UserRound, X } from "lucide-react";
import { Screen, Button } from "../components/ui.jsx";
import AccountBox from "../components/AccountBox.jsx";
import { useAuth } from "../auth.js";
import { useI18n } from "../i18n.js";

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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold text-soft underline-offset-4 hover:underline"
      >
        <UserRound className="h-4 w-4" /> {t("account.open")}
      </button>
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

// The whole screen is one viewport tall: the illustration takes whatever space
// is left, the form keeps its size, and landscape phones get two columns.
export default function Home({ onStart, initialCode = "" }) {
  const { t, lang, setLang } = useI18n();
  const [mode, setMode] = useState(initialCode ? "join" : null);
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode);
  const [artReady, setArtReady] = useState(false);
  const artRef = useRef(null);

  // The page and its illustration appear together: nothing shows until the
  // picture has loaded, with a short fallback so a slow image never blocks it.
  useEffect(() => {
    if (artRef.current?.complete) setArtReady(true);
    const timer = setTimeout(() => setArtReady(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  const trimmedName = name.trim();

  function handleHost() {
    if (!trimmedName) return;
    onStart({ code: randomCode(), name: trimmedName });
  }

  function handleJoin() {
    const c = code.trim();
    if (!trimmedName || !/^[0-9]{4}$/.test(c)) return;
    onStart({ code: c, name: trimmedName });
  }

  return (
    <Screen fit wide>
      <div className={`mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-5 pb-3 short:gap-2 transition-opacity duration-300 ${artReady ? "opacity-100" : "opacity-0"} justify-center land:max-w-none land:flex-row land:items-stretch land:gap-8 land:pb-2 lg:max-w-5xl lg:flex-row lg:items-center lg:gap-16 lg:pb-6`}>
        <section className="flex min-h-0 min-w-0 shrink flex-col items-center justify-center text-center land:flex-1 lg:flex-1">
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

          <div className="flex min-h-0 w-full shrink justify-center py-3 lg:py-4">
            <img
              ref={artRef}
              src="/home-mark.webp"
              alt=""
              onLoad={() => setArtReady(true)}
              onError={() => setArtReady(true)}
              decoding="async"
              className="h-auto min-h-0 w-full max-w-sm shrink object-contain max-h-[34dvh] land:max-h-[62dvh] land:max-w-none lg:max-h-[46dvh] lg:max-w-md"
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

        <section className="flex w-full shrink-0 flex-col gap-2.5 px-3 short:gap-2 land:w-auto land:min-w-0 land:flex-1 land:shrink land:justify-center lg:w-auto lg:max-w-md lg:flex-1 lg:justify-center lg:px-0 land:px-0">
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
                  onClick={() => setMode(null)}
                  aria-label={t("home.back")}
                  className={`!w-auto shrink-0 !px-5 ${compactButton}`}
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                <Button
                  onClick={handleJoin}
                  disabled={!trimmedName || code.trim().length !== 4}
                  className={compactButton}
                >
                  {t("home.joinSubmit")} <ArrowRight className="h-5 w-5" />
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button onClick={handleHost} disabled={!trimmedName} className={compactButton}>
                <Plus className="h-5 w-5" /> {t("home.host")}
              </Button>
              <Button variant="secondary" onClick={() => setMode("join")} className={compactButton}>
                <LogIn className="h-5 w-5" /> {t("home.join")}
              </Button>
              <AccountEntry />
            </>
          )}
        </section>
      </div>
    </Screen>
  );
}
