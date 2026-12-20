// One-shot: pull en/de tables out of web/src/i18n.js into locale files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(root, "web/src/i18n.js"), "utf8").replace(/\r\n/g, "\n");
const start = src.indexOf("const messages = ");
const end = src.indexOf("\n};\n\nexport function detectLang");
if (start < 0 || end < 0) throw new Error("could not find messages object");
const objLiteral = src.slice(start + "const messages = ".length, end + 2);
const messages = Function(`"use strict"; return (${objLiteral});`)();

const outDir = path.join(root, "web/src/locales");
fs.mkdirSync(outDir, { recursive: true });

function writeLocale(code, table) {
  const body = JSON.stringify(table, null, 2);
  fs.writeFileSync(
    path.join(outDir, `${code}.js`),
    `// ${code} UI strings. Add keys here when the English catalog grows.\nexport default ${body};\n`
  );
}

writeLocale("en", messages.en);
writeLocale("de", messages.de);
console.log("wrote en/de", Object.keys(messages.en).length, "keys");
