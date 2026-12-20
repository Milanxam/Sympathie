import { createContext, createElement, useContext, useEffect, useMemo, useState } from "react";
import { LANG_CODES, languageInfo, matchLang } from "./locales/languages.js";
import { loadCatalog, messages } from "./locales/index.js";

const LANG_KEY = "sympathie.lang";

export { LANGUAGES } from "./locales/languages.js";
export { loadCatalog } from "./locales/index.js";

export function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && LANG_CODES.has(saved)) return saved;
  } catch {
    /* ignore */
  }
  const tags = [...(navigator.languages || []), navigator.language].filter(Boolean);
  for (const tag of tags) {
    const matched = matchLang(tag);
    if (matched) return matched;
  }
  return "en";
}

export function translate(lang, key, vars) {
  const table = messages[lang] || messages.en;
  let text = table[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

const I18nContext = createContext(null);

function applyDocumentLang(lang) {
  const info = languageInfo(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = info.dir || "ltr";
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const initial = detectLang();
    applyDocumentLang(initial);
    return initial;
  });
  // Catalogs load asynchronously. Bumping this redraws text once the chosen
  // language is in memory, including when the first paint used English fallback.
  const [catalogTick, setCatalogTick] = useState(0);

  useEffect(() => {
    applyDocumentLang(lang);
  }, [lang]);

  useEffect(() => {
    let cancelled = false;
    loadCatalog(lang)
      .then(() => {
        if (!cancelled) setCatalogTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const api = useMemo(() => {
    function setLang(next) {
      if (!LANG_CODES.has(next)) return;
      const apply = () => {
        try {
          localStorage.setItem(LANG_KEY, next);
        } catch {
          /* ignore */
        }
        setLangState(next);
      };
      // Keep the current language on screen until the new catalog is ready,
      // so the switch lands in one step.
      loadCatalog(next).then(apply).catch(apply);
    }
    function t(key, vars) {
      return translate(lang, key, vars);
    }
    return { lang, setLang, t };
  }, [lang, catalogTick]);

  return createElement(I18nContext.Provider, { value: api }, children);
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
