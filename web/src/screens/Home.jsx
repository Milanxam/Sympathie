import { useState } from "react";
import { ArrowRight, Plus, LogIn } from "lucide-react";
import { Screen, Button, inputClass } from "../components/ui.jsx";
import AccountBox from "../components/AccountBox.jsx";
import { useI18n } from "../i18n.js";

function randomCode() {
  let out = "";
  for (let i = 0; i < 4; i += 1) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

export default function Home({ onStart, initialCode = "" }) {
  const { t, lang, setLang } = useI18n();
  const [mode, setMode] = useState(initialCode ? "join" : null);
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode);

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
    <Screen>
      <div className="flex flex-1 flex-col py-4">
        <div
          className="mb-3 flex justify-center gap-2"
          role="group"
          aria-label={t("home.langLabel")}
        >
          {[
            ["de", "Deutsch"],
            ["en", "English"],
          ].map(([code, label]) => {
            const active = lang === code;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={active}
                onClick={() => setLang(code)}
                className={`min-h-11 rounded-full px-4 py-2 text-sm font-bold ring-1 ${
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

        <div className="text-center">
          <img
            src="/home-mark.png"
            alt=""
            className="mx-auto h-auto max-h-[30vh] w-full max-w-sm object-contain"
          />
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-primary">Sympathie</h1>
          <p className="mx-auto mt-3 max-w-xs text-balance text-base font-normal leading-relaxed text-muted">
            {t("home.tagline")}
          </p>
          <p className="mt-2 text-sm font-semibold text-soft">
            {t("home.taglineAccent")}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          <label className="block">
            <span className="mb-2 block text-left text-base font-semibold text-primary">
              {t("home.name")}
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={16}
              placeholder={t("home.namePlaceholder")}
              autoComplete="nickname"
              enterKeyHint="go"
              className="w-full rounded-2xl bg-surface-muted px-4 py-3 text-left text-base font-medium text-primary outline-none ring-1 ring-border placeholder:text-left placeholder:font-normal placeholder:text-faint focus:ring-2 focus:ring-[var(--color-accent)]"
            />
          </label>

          {mode !== "join" && (
            <Button onClick={handleHost} disabled={!trimmedName}>
              <Plus className="h-5 w-5" /> {t("home.host")}
            </Button>
          )}

          {mode === "join" ? (
            <>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-soft">
                  {t("home.code")}
                </span>
                <input
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  placeholder="0000"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  enterKeyHint="go"
                  className={`${inputClass} text-center text-4xl font-black tracking-[0.35em]`}
                />
              </label>
              <Button
                onClick={handleJoin}
                disabled={!trimmedName || code.trim().length !== 4}
              >
                {t("home.joinSubmit")} <ArrowRight className="h-5 w-5" />
              </Button>
              <Button variant="ghost" onClick={() => setMode(null)}>
                {t("home.back")}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setMode("join")}>
              <LogIn className="h-5 w-5" /> {t("home.join")}
            </Button>
          )}

          <AccountBox quiet />
        </div>
      </div>
    </Screen>
  );
}
