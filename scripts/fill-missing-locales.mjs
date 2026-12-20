// Translate only keys that exist in en.js but are missing from another locale.
// Used after new UI strings are added, without rewriting a finished catalog.
//
//   node scripts/fill-missing-locales.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localesDir = path.join(root, "web/src/locales");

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
const PLACEHOLDER = /\{[a-zA-Z0-9_]+\}/g;

function writeLocale(code, table) {
  const lines = Object.keys(en).map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(table[key] ?? en[key])},`);
  const body = `// ${code} UI strings. Add keys here when the English catalog grows.\nexport default {\n${lines.join("\n")}\n};\n`;
  fs.writeFileSync(path.join(localesDir, `${code}.js`), body);
}

async function translateWithPoe(code, entries) {
  const payload = Object.fromEntries(entries);
  const res = await fetch("https://api.poe.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.POE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.POE_MODEL || "Claude-Sonnet-4.6",
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "Translate UI strings for a party game. Return only a JSON object with the same keys. Keep placeholders like {name} unchanged. Keep the tone short and natural.",
        },
        {
          role: "user",
          content: `Target language code: ${code}\n${JSON.stringify(payload)}`,
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`poe ${res.status}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  const json = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(json);
}

async function translateChrome(code, texts) {
  const url = new URL("https://clients5.google.com/translate_a/t");
  url.searchParams.set("client", "dict-chrome-ex");
  url.searchParams.set("sl", "en");
  url.searchParams.set("tl", code === "zh" ? "zh-CN" : code);
  for (const text of texts) url.searchParams.append("q", text);
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`chrome ${res.status}`);
  const data = await res.json();
  return data.map((row) => (Array.isArray(row) ? row[0] : row));
}

for (const { code } of LANGUAGES) {
  if (code === "en") continue;
  const file = path.join(localesDir, `${code}.js`);
  const table = { ...(await import(pathToFileURL(file).href + `?t=${Date.now()}`)).default };
  const missing = Object.keys(en).filter((key) => !(key in table) || table[key] == null || table[key] === "");
  if (!missing.length) {
    console.log(code, "complete");
    continue;
  }
  console.log(code, "missing", missing.length);
  const entries = missing.map((key) => [key, en[key]]);
  let translated = {};
  try {
    if (process.env.POE_API_KEY) translated = await translateWithPoe(code, entries);
    else throw new Error("no poe");
  } catch (err) {
    console.log("  poe failed, chrome fallback:", err.message);
    const values = await translateChrome(
      code,
      missing.map((key) => en[key])
    );
    missing.forEach((key, i) => {
      translated[key] = values[i] || en[key];
    });
  }
  for (const key of missing) {
    let value = typeof translated[key] === "string" && translated[key].trim() ? translated[key] : en[key];
    const srcMarks = (en[key].match(PLACEHOLDER) || []).join();
    const dstMarks = (String(value).match(PLACEHOLDER) || []).join();
    if (srcMarks !== dstMarks) value = en[key];
    table[key] = value;
  }
  writeLocale(code, table);
  console.log("  wrote", code);
}
