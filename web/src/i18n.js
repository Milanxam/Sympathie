import { createContext, createElement, useContext, useEffect, useMemo, useState } from "react";
import { LANG_CODES, languageInfo, matchLang } from "./locales/languages.js";
import { messages } from "./locales/index.js";

const LANG_KEY = "sympathie.lang";

export { LANGUAGES } from "./locales/languages.js";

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

  useEffect(() => {
    applyDocumentLang(lang);
  }, [lang]);

  const api = useMemo(() => {
    function setLang(next) {
      if (!LANG_CODES.has(next)) return;
      try {
        localStorage.setItem(LANG_KEY, next);
      } catch {
        /* ignore */
      }
      setLangState(next);
    }
    function t(key, vars) {
      return translate(lang, key, vars);
    }
    return { lang, setLang, t };
  }, [lang]);

  return createElement(I18nContext.Provider, { value: api }, children);
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
