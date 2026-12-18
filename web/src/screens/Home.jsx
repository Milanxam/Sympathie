import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, LogIn, UserRound, X } from "lucide-react";
import { Screen, Button } from "../components/ui.jsx";
import AccountBox from "../components/AccountBox.jsx";
import { useAuth } from "../auth.js";
import { useI18n } from "../i18n.js";

const fieldClass =
  "w-full rounded-2xl bg-surface-muted px-4 py-2.5 text-center text-[15px] font-medium text-primary outline-none ring-1 ring-border placeholder:text-center placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)] short:py-2";

const labelClass = "mb-1 block text-center text-sm font-semibold text-primary short:mb-0.5";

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

// One centered column: language, art, title, form. Fixed text boxes so DE/EN
// swaps do not reflow the layout; fit viewport with no scroll on phones.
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
  const artRef = useRef(null);

  useEffect(() => {
    if (artRef.current?.complete) setArtReady(true);
    const timer = setTimeout(() => setArtReady(true), 1500);
    return () => clearTimeout(timer);
  }, []);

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
      <div
        className={`mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col items-center justify-center overflow-hidden px-1 transition-opacity duration-300 sm:max-w-lg ${
          artReady ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex w-full flex-col items-center justify-center">
          <section className="flex w-full shrink-0 flex-col items-center text-center">
            <div
              className="mb-1.5 flex shrink-0 justify-center gap-2 short:mb-1"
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
                    className={`flex min-h-9 w-[5.75rem] items-center justify-center rounded-full px-3 py-1 text-sm font-bold ring-1 ${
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

            <div className="flex h-[min(22dvh,9.5rem)] w-full shrink-0 items-center justify-center short:h-[min(18dvh,7.5rem)]">
              <img
                ref={artRef}
                src="/home-mark.webp"
                alt=""
                onLoad={() => setArtReady(true)}
                onError={() => setArtReady(true)}
                decoding="async"
                className="h-full w-auto max-w-full object-contain"
              />
            </div>

            <h1 className="mt-1 shrink-0 text-3xl font-bold tracking-tight text-primary short:mt-0.5 short:text-2xl">
              Sympathie
            </h1>
            {/* Fixed height so DE/EN taglines do not shift the form below. */}
            <p className="mx-auto mt-1.5 flex min-h-[3.6rem] max-w-[17rem] shrink-0 items-center justify-center text-balance text-center text-[14px] leading-snug text-muted short:mt-1 short:min-h-[3.2rem] short:text-[13px]">
              {t("home.tagline")}
            </p>
            <p className="mt-0.5 flex h-5 shrink-0 items-center justify-center text-sm font-semibold text-soft tiny:hidden">
              {t("home.taglineAccent")}
            </p>
          </section>

          <section className="mt-3 flex w-full shrink-0 flex-col items-stretch gap-2 px-2 short:mt-2 short:gap-1.5 sm:max-w-md sm:px-0">
            <label className="block w-full">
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
                <label className="block w-full">
                  <span className={labelClass}>{t("home.code")}</span>
                  <input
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
                  <Plus className="h-5 w-5 shrink-0" /> {t("home.host")}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCode(previousRoom?.code || "");
                    setMode("join");
                  }}
                  className={compactButton}
                >
                  <LogIn className="h-5 w-5 shrink-0" /> {t("home.join")}
                </Button>
                <AccountEntry />
              </>
            )}
          </section>
        </div>
      </div>
    </Screen>
  );
}
