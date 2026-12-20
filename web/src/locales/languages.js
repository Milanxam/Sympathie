// Add a language: append an entry here, add web/src/locales/<code>.js
// (copy en.js and translate), and add a loader in locales/index.js.
// Missing keys fall back to English.
export const LANGUAGES = [
  { code: "en", native: "English", dir: "ltr" },
  { code: "de", native: "Deutsch", dir: "ltr" },
  { code: "ko", native: "한국어", dir: "ltr" },
  { code: "es", native: "Español", dir: "ltr" },
  { code: "fr", native: "Français", dir: "ltr" },
  { code: "it", native: "Italiano", dir: "ltr" },
  { code: "pt", native: "Português", dir: "ltr" },
  { code: "nl", native: "Nederlands", dir: "ltr" },
  { code: "pl", native: "Polski", dir: "ltr" },
  { code: "ru", native: "Русский", dir: "ltr" },
  { code: "ja", native: "日本語", dir: "ltr" },
  { code: "zh", native: "中文", dir: "ltr", aliases: ["zh-hans", "zh-cn", "zh-sg", "zh-tw", "zh-hk", "zh-hant"] },
  { code: "ar", native: "العربية", dir: "rtl" },
  { code: "tr", native: "Türkçe", dir: "ltr" },
  { code: "sv", native: "Svenska", dir: "ltr" },
  { code: "hi", native: "हिन्दी", dir: "ltr" },
  { code: "id", native: "Bahasa Indonesia", dir: "ltr" },
  { code: "vi", native: "Tiếng Việt", dir: "ltr" },
  { code: "th", native: "ไทย", dir: "ltr" },
  { code: "uk", native: "Українська", dir: "ltr" },
];

export const LANG_CODES = new Set(LANGUAGES.map((lang) => lang.code));

export function languageInfo(code) {
  return LANGUAGES.find((lang) => lang.code === code) || LANGUAGES[0];
}

/** Map a BCP-47 tag (ko-KR, pt-BR, zh-Hans) onto a supported app language. */
export function matchLang(tag) {
  if (!tag) return null;
  const lower = String(tag).trim().toLowerCase().replace(/_/g, "-");
  if (LANG_CODES.has(lower)) return lower;
  for (const lang of LANGUAGES) {
    if (lang.aliases?.includes(lower)) return lang.code;
  }
  const base = lower.split("-")[0];
  if (LANG_CODES.has(base)) return base;
  for (const lang of LANGUAGES) {
    if (lang.aliases?.some((alias) => alias === base || alias.startsWith(`${base}-`))) {
      return lang.code;
    }
  }
  return null;
}
