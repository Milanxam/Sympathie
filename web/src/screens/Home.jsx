import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Plus, LogIn, UserRound, X } from "lucide-react";
import { Screen, Button } from "../components/ui.jsx";
import AccountBox from "../components/AccountBox.jsx";
import StarRating from "../components/StarRating.jsx";
import { useAuth } from "../auth.js";
import { LANGUAGES, useI18n } from "../i18n.js";

const fieldClass =
  "w-full rounded-2xl bg-surface-muted px-4 py-2.5 text-center text-[15px] font-medium text-primary outline-none ring-1 ring-border placeholder:text-center placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)] short:py-2";

const labelClass = "mb-1.5 block text-center text-base font-semibold text-primary short:mb-1";

// Match the name field's width, height, and radius.
const homeButton = "!min-h-0 !rounded-2xl !px-4 !py-2.5 !text-[15px]";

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

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (email) return <AccountBox quiet />;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className={homeButton}>
        <UserRound className="h-4 w-4" /> {t("account.open")}
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-4 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-dialog-title"
            className="w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="account-dialog-title" className="sr-only">
              {t("account.title")}
            </p>
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                autoFocus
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

// Language switch stays pinned to the top; hero flexes into leftover height
// without fighting the iOS browser chrome. Same shell for host and join.
export default function Home({
  onStart,
  initialCode = "",
  initialName = "",
  previousRoom = null,
}) {
  const { t, lang, setLang } = useI18n();
  const { email } = useAuth();
  const [mode, setMode] = useState(initialCode ? "join" : null);
  const [name, setName] = useState(initialName || previousRoom?.name || "");
  const [code, setCode] = useState(initialCode || "");
  const [ratingOpen, setRatingOpen] = useState(false);
  const trimmedName = name.trim();

  function handleHost() {
    if (!trimmedName) return;
    onStart({ code: randomCode(), name: trimmedName, fresh: true });
  }

  function handleJoin() {
    const c = code.trim();
    if (!trimmedName || !/^[0-9]{4}$/.test(c)) return;
    onStart({ code: c, name: trimmedName });
  }

  return (
    <Screen fit wide>
      <div className={`mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col px-5 pt-1 short:px-4 sm:max-w-xl sm:px-8 lg:max-w-2xl ${email ? "pb-3 short:pb-3" : "pb-6 short:pb-4"}`}>
        <label className="mb-2 flex shrink-0 items-center justify-center short:mb-1.5">
          <span className="sr-only">{t("home.langLabel")}</span>
          <span className="relative inline-flex max-w-[12rem]">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label={t("home.langLabel")}
              className="min-h-9 w-full appearance-none rounded-full bg-surface py-1.5 pl-4 pr-9 text-center text-sm font-bold text-primary ring-1 ring-border outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            >
              {LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.native}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary"
              aria-hidden
            />
          </span>
        </label>

        <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-0">
          {/* Keep the picture, title, and form together in the middle on tall and wide screens. */}
          <div className="flex min-h-0 w-full min-w-0 shrink items-end justify-center">
            <img
              src="/home-mark.webp"
              alt={t("home.artAlt")}
              decoding="async"
              fetchpriority="high"
              className={
                email
                  ? "max-h-[min(32svh,16rem)] w-full object-contain short:max-h-[min(22svh,9rem)]"
                  : "max-h-[min(42svh,22rem)] w-full object-contain short:max-h-[min(26svh,10.5rem)]"
              }
            />
          </div>

          <h1 className={`piko-text shrink-0 text-3xl font-bold tracking-tight text-primary short:text-2xl ${email ? "mt-2 short:mt-1.5" : "mt-3 short:mt-2"}`}>
            Piko
          </h1>
          <p className={`mx-auto max-w-[20rem] shrink-0 px-1 text-balance text-center text-[15px] leading-snug text-muted short:text-[13px] ${email ? "mt-1.5 short:mt-1" : "mt-2 short:mt-1.5"}`}>
            {t("home.tagline")}
          </p>
          <p className={`shrink-0 text-center text-sm font-semibold text-soft tiny:hidden ${email ? "mt-1.5" : "mt-2"}`}>
            {t("home.taglineAccent")}
          </p>

          <section className={`flex w-full max-w-sm shrink-0 flex-col px-0 ${email ? "mt-3 gap-2 short:mt-2 short:gap-2" : "mt-4 gap-3 short:mt-3 short:gap-2.5"}`}>
            <form
              className={`flex w-full flex-col ${email ? "gap-2 short:gap-2" : "gap-3 short:gap-2.5"}`}
              onSubmit={(e) => {
                e.preventDefault();
                if (mode === "join") handleJoin();
                else handleHost();
              }}
            >
            <label className="block w-full" htmlFor="home-name">
              <span className={labelClass}>{t("home.name")}</span>
              <input
                id="home-name"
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
                <label className="block w-full" htmlFor="home-code">
                  <span className={labelClass}>{t("home.code")}</span>
                  <input
                    id="home-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="0000"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    enterKeyHint="go"
                    className={`${fieldClass} text-2xl font-black tracking-[0.35em]`}
                  />
                </label>
                <div className="flex w-full gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setMode(null);
                      setCode("");
                    }}
                    aria-label={t("home.back")}
                    className={`!w-auto shrink-0 !px-4 ${homeButton}`}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="submit"
                    onClick={handleJoin}
                    disabled={!trimmedName || code.trim().length !== 4}
                    className={homeButton}
                  >
                    {t("home.joinSubmit")} <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <div className={`flex w-full flex-col ${email ? "gap-2 short:gap-2" : "gap-3 short:gap-2.5"}`}>
                <Button type="submit" onClick={handleHost} disabled={!trimmedName} className={homeButton}>
                  <Plus className="h-4 w-4 shrink-0" /> {t("home.host")}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCode(previousRoom?.code || "");
                    setMode("join");
                  }}
                  className={homeButton}
                >
                  <LogIn className="h-4 w-4 shrink-0" /> {t("home.join")}
                </Button>
              </div>
            )}
            </form>
            {mode !== "join" && <AccountEntry />}
            <p className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-faint">
              <a className="underline" href="/privacy.html">
                {t("legal.privacy")}
              </a>
              <a className="underline" href="/support.html">
                {t("legal.support")}
              </a>
              <a className="underline" href="/delete-account.html">
                {t("legal.delete")}
              </a>
              <button type="button" className="underline" onClick={() => setRatingOpen(true)}>
                {t("legal.rate")}
              </button>
            </p>
            {ratingOpen && <StarRating source="footer" onClose={() => setRatingOpen(false)} />}
          </section>
        </div>
      </div>
    </Screen>
  );
}
