// Merge built-in deck labels and prompts into en.js / de.js so every language
// can translate cards through the same catalog.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const decksSrc = fs.readFileSync(path.join(root, "web/src/decks.js"), "utf8");

function extractArray(name) {
  const marker = `const ${name} = `;
  const start = decksSrc.indexOf(marker);
  if (start < 0) throw new Error(`missing ${name}`);
  let i = start + marker.length;
  let depth = 0;
  let started = false;
  for (; i < decksSrc.length; i += 1) {
    const ch = decksSrc[i];
    if (ch === "[" || ch === "{") {
      depth += 1;
      started = true;
    } else if (ch === "]" || ch === "}") {
      depth -= 1;
      if (started && depth === 0) {
        i += 1;
        break;
      }
    }
  }
  return Function(`"use strict"; return (${decksSrc.slice(start + marker.length, i)});`)();
}

const ANIMALS = extractArray("ANIMALS");
const SCENARIOS = extractArray("SCENARIOS");
const GENERIC_PROMPTS = extractArray("GENERIC_PROMPTS");
const DECK_PROMPTS = extractArray("DECK_PROMPTS");

async function load(code) {
  const mod = await import(pathToFileURL(path.join(root, `web/src/locales/${code}.js`)).href);
  return { ...mod.default };
}

function write(code, table) {
  fs.writeFileSync(
    path.join(root, `web/src/locales/${code}.js`),
    `// ${code} UI strings. Add keys here when the English catalog grows.\nexport default ${JSON.stringify(table, null, 2)};\n`
  );
}

const en = await load("en");
const de = await load("de");

for (const [id, , enLabel, deLabel] of ANIMALS) {
  en[`card.${id}`] = enLabel;
  de[`card.${id}`] = deLabel;
}
for (const deck of SCENARIOS) {
  en[`scenario.${deck.id}`] = deck.name[0];
  de[`scenario.${deck.id}`] = deck.name[1];
  for (const [id, , enLabel, deLabel] of deck.cards) {
    en[`card.${id}`] = enLabel;
    de[`card.${id}`] = deLabel;
  }
}
GENERIC_PROMPTS.forEach((pair, i) => {
  en[`prompt.generic.${i}`] = pair[0];
  de[`prompt.generic.${i}`] = pair[1];
});
for (const [deckId, pairs] of Object.entries(DECK_PROMPTS)) {
  pairs.forEach((pair, i) => {
    en[`prompt.${deckId}.${i}`] = pair[0];
    de[`prompt.${deckId}.${i}`] = pair[1];
  });
}

write("en", en);
write("de", de);
console.log("en keys", Object.keys(en).length, "de keys", Object.keys(de).length);
