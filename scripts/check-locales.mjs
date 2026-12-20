import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "web/src/locales");
const { LANGUAGES } = await import(pathToFileURL(path.join(dir, "languages.js")).href);
const en = (await import(pathToFileURL(path.join(dir, "en.js")).href)).default;
const keys = Object.keys(en);
const watch = [
  "home.host",
  "home.join",
  "home.joinSubmit",
  "home.back",
  "home.code",
  "lobby.code",
  "lobby.host",
  "lobby.leave",
  "deck.label",
  "light.close",
  "pin.title",
  "home.taglineAccent",
];

let failed = false;
for (const { code } of LANGUAGES) {
  const table = (await import(pathToFileURL(path.join(dir, `${code}.js`)).href)).default;
  const missing = keys.filter((k) => !(k in table));
  const extra = Object.keys(table).filter((k) => !(k in en));
  const broken = keys.filter((k) => {
    const a = (en[k].match(/\{[a-zA-Z0-9_]+\}/g) || []).join();
    const b = (String(table[k] || "").match(/\{[a-zA-Z0-9_]+\}/g) || []).join();
    return a !== b;
  });
  if (missing.length || extra.length || broken.length) {
    failed = true;
    console.log(code, { missing: missing.length, extra: extra.length, broken });
  } else {
    console.log(code, "ok", keys.length);
  }
  if (code !== "en") {
    for (const k of watch) console.log(`  ${k}: ${table[k]}`);
  }
}
if (failed) process.exit(1);
