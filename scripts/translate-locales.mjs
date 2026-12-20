// Translate web/src/locales/en.js into every language in languages.js.
// Prefers Claude via Poe (same key as lecture-to-anki), then Google Translate.
//
//   node scripts/translate-locales.mjs
//   node scripts/translate-locales.mjs --lang ko --force ko
//
// Looks for POE_API_KEY in the environment, this repo's .env, then the
// lecture-to-anki / sibling Anki project .env files. Never commit the key.
// Existing de.js is kept (human-reviewed). Pass --force de to overwrite.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localesDir = path.join(root, "web/src/locales");

const POE_MODELS = [
  process.env.POE_MODEL,
  "Claude-Sonnet-4.6",
  "GPT-5.4",
  "Claude-Opus-4.7",
  "GPT-5.2-Instant",
].filter(Boolean);

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

function loadPoeKey() {
  if (process.env.POE_API_KEY) return process.env.POE_API_KEY;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates = [
    path.join(root, ".env"),
    path.join(root, "..", "lecture_to_Anki-20261024T175714Z-1-001", "lecture_to_Anki", ".env"),
    path.join(home, "Desktop", "programms", "lecture_to_Anki-20261024T175714Z-1-001", "lecture_to_Anki", ".env"),
    path.join(root, "..", "anki-for-vocab", ".env"),
    path.join(root, "..", "Anki from text-20261024T175711Z-1-001", "Anki from text", ".env"),
  ];
  for (const file of candidates) {
    const key = readEnvFile(file).POE_API_KEY;
    if (key) {
      process.env.POE_API_KEY = key;
      return key;
    }
  }
  return "";
}

loadPoeKey();

const { LANGUAGES } = await import(pathToFileURL(path.join(localesDir, "languages.js")).href);
const en = (await import(pathToFileURL(path.join(localesDir, "en.js")).href)).default;

const args = process.argv.slice(2);
const only = args.includes("--lang") ? args[args.indexOf("--lang") + 1] : "";
const forceAll = args.includes("--force-all");
const force = new Set(
  args.flatMap((arg, i) => (arg === "--force" ? [args[i + 1]] : [])).filter(Boolean)
);

const TARGETS = LANGUAGES.map((l) => l.code).filter((code) => code !== "en");

const PLACEHOLDER = /\{[a-zA-Z0-9_]+\}/g;

function protect(text) {
  const held = [];
  const masked = String(text).replace(PLACEHOLDER, (m) => {
    held.push(m);
    return `⟦${held.length - 1}⟧`;
  });
  return { masked, held };
}

function restore(text, held) {
  return String(text).replace(/⟦(\d+)⟧/g, (_, i) => held[Number(i)] ?? _);
}

function writeLocale(code, table) {
  fs.writeFileSync(
    path.join(localesDir, `${code}.js`),
    `// ${code} UI strings. Add keys here when the English catalog grows.\nexport default ${JSON.stringify(table, null, 2)};\n`
  );
}

function parseModelJson(text) {
  let cleaned = String(text || "").trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) cleaned = cleaned.slice(start, end + 1);
  return JSON.parse(cleaned);
}

async function translateWithPoe(target, entries) {
  const key = process.env.POE_API_KEY;
  if (!key) return null;
  const payload = Object.fromEntries(entries.map(([k, v]) => [k, v]));
  const prompt = `Translate this JSON object of UI strings for a casual party game app from English into language code "${target}".
Rules:
- Keep every JSON key unchanged.
- Keep placeholders exactly like {name}, {count}, {code}, {done}, {total}.
- Keep the brand names "Sympathie" and "Pinterest".
- Keep emoji.
- Use short, natural game-UI wording (buttons like Join, Back, Close, Save).
- "Room code" means a game lobby code, not a hotel room.
Return ONLY valid JSON, no markdown.`;

  let lastError = null;
  for (const model of POE_MODELS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90000);
      const res = await fetch("https://api.poe.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        signal: ctrl.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: JSON.stringify(payload) },
          ],
        }),
      });
      clearTimeout(timer);
      if (!res.ok) {
        lastError = new Error(`Poe ${model} ${res.status}: ${await res.text()}`);
        continue;
      }
      const data = await res.json();
      const parsed = parseModelJson(data.choices?.[0]?.message?.content || "");
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Poe translation failed");
}

async function translateWithGoogle(target, texts) {
  const key = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!key) return null;
  const out = [];
  for (let i = 0; i < texts.length; i += 40) {
    const chunk = texts.slice(i, i + 40);
    const url = new URL("https://translation.googleapis.com/language/translate/v2");
    url.searchParams.set("key", key);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: chunk,
        source: "en",
        target,
        format: "text",
      }),
    });
    if (!res.ok) throw new Error(`Google ${res.status}: ${await res.text()}`);
    const data = await res.json();
    for (const row of data.data.translations) out.push(row.translatedText);
  }
  return out;
}

function googleTarget(code) {
  return code === "zh" ? "zh-CN" : code;
}

// Chrome's public Google Translate endpoint — used when no billed key is set.
async function translateWithGoogleChrome(target, texts) {
  const out = [];
  for (let i = 0; i < texts.length; i += 20) {
    const chunk = texts.slice(i, i + 20);
    const url = new URL("https://clients5.google.com/translate_a/t");
    url.searchParams.set("client", "dict-chrome-ex");
    url.searchParams.set("sl", "en");
    url.searchParams.set("tl", googleTarget(target));
    for (const text of chunk) url.searchParams.append("q", text);
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) throw new Error(`google-chrome ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data) || data.length !== chunk.length) {
      throw new Error(`google-chrome unexpected payload for ${target}`);
    }
    out.push(...data.map((row) => (Array.isArray(row) ? row[0] : row)));
    await new Promise((r) => setTimeout(r, 80));
  }
  return out;
}

function chunkEntries(table, size) {
  const entries = Object.entries(table);
  const chunks = [];
  for (let i = 0; i < entries.length; i += size) chunks.push(entries.slice(i, i + size));
  return chunks;
}

async function translateLang(code) {
  const file = path.join(localesDir, `${code}.js`);
  // Keep the human-reviewed German catalog unless explicitly forced.
  if (code === "de" && fs.existsSync(file) && !force.has("de") && only !== "de") {
    console.log("keep existing de.js");
    return;
  }
  if (fs.existsSync(file) && !forceAll && !force.has(code) && !(only && only === code)) {
    console.log(`keep existing ${code}.js`);
    return;
  }

  console.log(`translating ${code}…`);
  const table = {};
  const engine = process.env.POE_API_KEY
    ? "poe"
    : process.env.GOOGLE_TRANSLATE_API_KEY
      ? "google"
      : "google-chrome";
  console.log(`  engine: ${engine}`);

  if (engine === "poe") {
    const chunks = chunkEntries(en, 30);
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      process.stdout.write(`  chunk ${i + 1}/${chunks.length}\n`);
      const translated = await translateWithPoe(code, chunk);
      for (const [key, src] of chunk) {
        const value = translated[key];
        table[key] = typeof value === "string" && value.trim() ? value : src;
      }
    }
  } else {
    const keys = Object.keys(en);
    const protectedTexts = keys.map((key) => protect(en[key]));
    let translated;
    if (engine === "google") {
      translated = await translateWithGoogle(
        googleTarget(code),
        protectedTexts.map((p) => p.masked)
      );
    } else {
      translated = await translateWithGoogleChrome(
        code,
        protectedTexts.map((p) => p.masked)
      );
    }
    keys.forEach((key, i) => {
      table[key] = restore(
        String(translated[i] || en[key]).replace(/\\\//g, "/"),
        protectedTexts[i].held
      );
    });
  }

  // Keep any placeholder that the engine dropped.
  for (const [key, src] of Object.entries(en)) {
    const srcMarks = src.match(PLACEHOLDER) || [];
    const dstMarks = String(table[key] || "").match(PLACEHOLDER) || [];
    if (srcMarks.join() !== dstMarks.join()) table[key] = src;
  }

  writeLocale(code, table);
  console.log(`  wrote ${code}.js (${Object.keys(table).length} keys)`);
}

const langs = only ? [only] : TARGETS;
for (const code of langs) {
  if (code === "en") continue;
  await translateLang(code);
}
