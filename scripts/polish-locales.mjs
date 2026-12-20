// Hand-fix short UI labels that Google Translate routinely gets wrong
// (Close → near, Back → body part, Save → rescue, Room → hotel room).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "web/src/locales");

const POLISH = {
  ko: {
    "home.joinSubmit": "참가",
    "home.back": "뒤로",
    "home.code": "방 코드",
    "lobby.code": "방 코드",
    "lobby.host": "호스트",
    "lobby.leave": "나가기",
    "deck.label": "이름",
    "deck.edit": "편집",
    "light.close": "닫기",
    "account.close": "닫기",
    "account.save": "저장",
    "pin.title": "Pinterest",
    "pin.search": "검색",
    "home.taglineAccent": "사이좋게.",
  },
  es: {
    "home.code": "Código de sala",
    "lobby.code": "Código de sala",
    "lobby.leave": "Salir",
    "light.close": "Cerrar",
    "account.close": "Cerrar",
    "account.save": "Guardar",
    "home.taglineAccent": "Sé cercano.",
  },
  fr: {
    "home.back": "Retour",
    "home.code": "Code de la salle",
    "lobby.code": "Code de la salle",
    "home.taglineAccent": "Soyez complices.",
  },
  it: {
    "home.joinSubmit": "Entra",
    "home.code": "Codice stanza",
    "lobby.code": "Codice stanza",
    "light.close": "Chiudi",
    "account.close": "Chiudi",
    "home.taglineAccent": "Siate affini.",
  },
  pt: {
    "home.joinSubmit": "Entrar",
    "home.code": "Código da sala",
    "lobby.code": "Código da sala",
    "lobby.leave": "Sair",
    "lobby.host": "Anfitrião",
    "home.taglineAccent": "Sejam próximos.",
  },
  nl: {
    "home.back": "Terug",
    "home.code": "Kamercode",
    "lobby.code": "Kamercode",
    "deck.edit": "Bewerken",
    "light.close": "Sluiten",
    "account.close": "Sluiten",
    "account.save": "Opslaan",
    "pin.search": "Zoeken",
    "home.taglineAccent": "Wees verwant.",
  },
  pl: {
    "home.back": "Wstecz",
    "lobby.leave": "Wyjdź",
    "deck.edit": "Edytuj",
    "light.close": "Zamknij",
    "account.close": "Zamknij",
    "account.save": "Zapisz",
    "account.delete": "Usuń",
    "pin.title": "Pinterest",
    "qr.shareMore": "Udostępnij",
    "account.share": "Udostępnij",
    "home.taglineAccent": "Bądźcie blisko.",
  },
  ru: {
    "home.code": "Код комнаты",
    "lobby.code": "Код комнаты",
    "lobby.leave": "Выйти",
    "deck.done": "Готово",
    "light.close": "Закрыть",
    "account.close": "Закрыть",
    "account.save": "Сохранить",
    "pin.title": "Pinterest",
    "qr.shareMore": "Поделиться",
    "account.share": "Поделиться",
    "rank.lock": "Зафиксировать порядок",
    "home.taglineAccent": "Будьте близки.",
  },
  ja: {
    "light.close": "閉じる",
    "account.close": "閉じる",
    "deck.done": "完了",
    "pin.title": "Pinterest",
    "home.taglineAccent": "なかよく。",
  },
  zh: {
    "home.back": "返回",
    "home.code": "房间号",
    "lobby.code": "房间号",
    "lobby.host": "房主",
    "account.save": "保存",
    "pin.title": "Pinterest",
    "home.taglineAccent": "做彼此的知己。",
  },
  ar: {
    "home.joinSubmit": "انضمام",
    "home.back": "رجوع",
    "lobby.leave": "مغادرة",
    "lobby.host": "المضيف",
    "deck.label": "التسمية",
    "deck.edit": "تعديل",
    "deck.customAddCard": "إضافة",
    "pin.search": "بحث",
    "light.close": "إغلاق",
    "account.close": "إغلاق",
    "account.save": "حفظ",
    "account.delete": "حذف",
    "account.share": "مشاركة",
    "qr.shareMore": "مشاركة",
    "reveal.skip": "تخطي",
    "pin.title": "Pinterest",
    "home.taglineAccent": "كونوا أقرب.",
  },
  tr: {
    "home.joinSubmit": "Katıl",
    "deck.edit": "Düzenle",
    "deck.customAddCard": "Ekle",
    "pin.search": "Ara",
    "light.close": "Kapat",
    "account.close": "Kapat",
    "account.save": "Kaydet",
    "qr.shareMore": "Paylaş",
    "account.share": "Paylaş",
    "pin.title": "Pinterest",
    "home.taglineAccent": "Yakın olun.",
  },
  sv: {
    "home.joinSubmit": "Gå med",
    "deck.label": "Etikett",
    "light.close": "Stäng",
    "account.close": "Stäng",
    "pin.search": "Sök",
    "deck.customAddCard": "Lägg till",
    "home.taglineAccent": "Var nära.",
  },
  hi: {
    "home.joinSubmit": "शामिल हों",
    "home.back": "वापस",
    "home.code": "रूम कोड",
    "lobby.code": "रूम कोड",
    "lobby.leave": "छोड़ें",
    "light.close": "बंद करें",
    "account.close": "बंद करें",
    "deck.edit": "संपादित करें",
    "deck.customAddCard": "जोड़ें",
    "account.save": "सहेजें",
    "account.delete": "हटाएँ",
    "home.taglineAccent": "अपनेपन से।",
  },
  id: {
    "home.code": "Kode ruangan",
    "lobby.code": "Kode ruangan",
    "lobby.leave": "Keluar",
    "deck.customAddCard": "Tambah",
    "pin.search": "Cari",
    "light.close": "Tutup",
    "account.close": "Tutup",
    "account.save": "Simpan",
    "qr.shareMore": "Bagikan",
    "account.share": "Bagikan",
    "reveal.skip": "Lewati",
    "home.taglineAccent": "Jadilah dekat.",
  },
  vi: {
    "home.back": "Quay lại",
    "deck.edit": "Sửa",
    "account.save": "Lưu",
    "reveal.skip": "Bỏ qua",
    "home.taglineAccent": "Hãy thân thiết.",
  },
  th: {
    "pin.title": "Pinterest",
    "home.taglineAccent": "เป็นพวกเดียวกัน",
  },
  uk: {
    "rank.lock": "Зафіксувати порядок",
    "home.taglineAccent": "Будьте близькі.",
  },
};

function write(code, table) {
  fs.writeFileSync(
    path.join(dir, `${code}.js`),
    `// ${code} UI strings. Add keys here when the English catalog grows.\nexport default ${JSON.stringify(table, null, 2)};\n`
  );
}

for (const [code, patch] of Object.entries(POLISH)) {
  const table = {
    ...(await import(pathToFileURL(path.join(dir, `${code}.js`)).href + `?t=${Date.now()}`)).default,
  };
  Object.assign(table, patch);
  for (const [key, value] of Object.entries(table)) {
    if (typeof value === "string") {
      table[key] = value.replace(/핀터레스트|Пинтерест|ピンタレスト|بينتريست|พินเทอเรสต์|Pinteresta|Pinterest'te/g, "Pinterest");
    }
  }
  write(code, table);
  console.log("polished", code, Object.keys(patch).length);
}
