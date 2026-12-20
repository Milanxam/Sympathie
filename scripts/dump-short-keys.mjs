import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "web/src/locales");
const { LANGUAGES } = await import(pathToFileURL(path.join(dir, "languages.js")).href);
const keys = [
  "home.joinSubmit",
  "home.back",
  "lobby.leave",
  "lobby.host",
  "deck.done",
  "deck.edit",
  "deck.customAddCard",
  "pin.search",
  "qr.close",
  "qr.shareMore",
  "prompt.start",
  "rank.lock",
  "reveal.next",
  "reveal.end",
  "reveal.skip",
  "account.close",
  "account.save",
  "account.share",
  "account.delete",
  "light.close",
  "host.claim",
];
for (const { code } of LANGUAGES) {
  if (code === "en" || code === "de") continue;
  const table = (await import(pathToFileURL(path.join(dir, `${code}.js`)).href)).default;
  console.log("\n==", code);
  for (const k of keys) console.log(k, "=", table[k]);
}
