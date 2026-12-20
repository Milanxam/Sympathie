// English stays in the first load. Every other language is fetched when it is
// chosen, so a new visit does not download all twenty catalogs.
// To add a language: create <code>.js, add a loader here, and list it in languages.js.
import en from "./en.js";

export const messages = { en };

const loaders = {
  de: () => import("./de.js"),
  ko: () => import("./ko.js"),
  es: () => import("./es.js"),
  fr: () => import("./fr.js"),
  it: () => import("./it.js"),
  pt: () => import("./pt.js"),
  nl: () => import("./nl.js"),
  pl: () => import("./pl.js"),
  ru: () => import("./ru.js"),
  ja: () => import("./ja.js"),
  zh: () => import("./zh.js"),
  ar: () => import("./ar.js"),
  tr: () => import("./tr.js"),
  sv: () => import("./sv.js"),
  hi: () => import("./hi.js"),
  id: () => import("./id.js"),
  vi: () => import("./vi.js"),
  th: () => import("./th.js"),
  uk: () => import("./uk.js"),
};

const pending = new Map();

/** Load one catalog. English is already present. Failed loads fall back later. */
export function loadCatalog(lang) {
  if (!lang || lang === "en" || messages[lang]) return Promise.resolve(messages[lang] || messages.en);
  const loader = loaders[lang];
  if (!loader) return Promise.resolve(messages.en);
  if (!pending.has(lang)) {
    pending.set(
      lang,
      loader()
        .then((mod) => {
          messages[lang] = mod.default;
          return mod.default;
        })
        .catch((err) => {
          pending.delete(lang);
          throw err;
        })
    );
  }
  return pending.get(lang);
}
