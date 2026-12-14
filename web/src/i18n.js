import { createContext, createElement, useContext, useEffect, useMemo, useState } from "react";

const LANG_KEY = "sympathie.lang";

const messages = {
  en: {
    "home.tagline":
      "The party game about how well you know each other. One person ranks in secret — everyone else guesses the order.",
    "home.taglineAccent": "Be kindred.",
    "home.name": "choose your name:",
    "home.namePlaceholder": "your name",
    "home.host": "Host a game",
    "home.join": "Join a game",
    "home.code": "Room code",
    "home.joinSubmit": "Join",
    "home.back": "Back",
    "home.langLabel": "Language",

    "game.joining": "Joining room {code}…",

    "lobby.leave": "Leave",
    "lobby.code": "Room code",
    "lobby.copied": "Copied",
    "lobby.copy": "Copy code",
    "lobby.players": "Players",
    "lobby.you": "(you)",
    "lobby.host": "Host",
    "lobby.away": "Away",
    "lobby.waitingPlayers": "Waiting for players…",
    "lobby.start": "Start game",
    "lobby.needPlayers": "Need at least 2 players — one ranks, the others guess.",
    "lobby.needDeck": "Add a deck with at least 5 cards.",
    "lobby.waitHost": "Waiting for the host to start…",

    "deck.done": "Done",
    "deck.addPhotos": "Add photos",
    "deck.uploading": "Uploading photos… {done}/{total}",
    "deck.cardCount": "{count} cards",
    "deck.needFiveInline": "· need 5 to play",
    "deck.label": "Label",
    "deck.empty": "No cards yet — add some photos.",
    "deck.mineTitle": "My decks",
    "deck.mineHint": "Decks in this game. Tap one to use it for the next round.",
    "deck.createTitle": "Create new decks",
    "deck.createHint": "Photos from your phone, a Pinterest search, a public board, or an emoji deck.",
    "deck.title": "Decks",
    "deck.tapActive": "tap to choose the active deck",
    "deck.addEmoji": "From text or emoji",
    "deck.scenarios": "Ready-made scenarios",
    "deck.customHint": "Build your own",
    "deck.customName": "Deck name",
    "deck.customNamePlaceholder": "Deck name",
    "deck.customEmoji": "Emoji",
    "deck.customText": "Add cards",
    "deck.customTextPlaceholder": "Add cards",
    "deck.customAddCard": "Add",
    "deck.edit": "Edit",
    "deck.customCreate": "Create deck ({count})",
    "deck.photos": "From your photos",
    "deck.photosHint": "Add from your photo library, the more the better.",
    "deck.fromGallery": "Choose photos",
    "deck.photoChosen": "{count} photos",
    "deck.photoMore": "Choose more",
    "deck.photoCreate": "Create deck",
    "deck.photoName": "Photo deck {n}",
    "deck.needFive": "Need at least 5 cards to play",

    "pin.title": "Pinterest",
    "pin.keyword": "Keyword",
    "pin.placeholder": "e.g. flower",
    "pin.search": "Search",
    "pin.searching": "Searching…",
    "pin.selected": "{count} selected",
    "pin.create": "Create deck from selected",
    "pin.add": "Add selected to this deck",
    "pin.adding": "Saving images… {done}/{total}",
    "pin.empty": "No pictures for that keyword.",
    "pin.auth":
      "Pinterest rejected the access token. Trial access may still be pending, or the token has expired.",
    "pin.missing": "Pinterest is not configured on the server yet.",
    "pin.failed": "Pinterest search failed. Try again in a moment.",
    "pin.limited": "Too many searches. Wait a minute and try again.",
    "pin.account":
      "Showing pins from the connected Pinterest account. Public keyword search turns on once Pinterest enables it for this app.",
    "pin.deckName": "Pinterest: {query}",

    "qr.scanHint": "Scan to join · tap to enlarge",
    "qr.scan": "Scan to join",
    "qr.close": "Tap anywhere to close",

    "prompt.waitTitle": "Get ready…",
    "prompt.waitBody":
      "{name} is ranking this round and picks the prompt and cards. You guess the order. Round {round}.",
    "prompt.someone": "Someone",
    "prompt.youRank": "Round {round} · You rank",
    "prompt.youHint": "Pick a prompt and a deck — everyone else guesses your secret order.",
    "prompt.label": "Prompt",
    "prompt.placeholder": "Rank these from best to worst…",
    "prompt.deck": "Deck",
    "prompt.cards": "Cards this round",
    "prompt.shuffle": "Reshuffle",
    "prompt.random": "Or generate a random question",
    "prompt.start": "Start round",
    "prompt.needPrompt": "Write a prompt to start.",

    "rank.locked": "Locked in!",
    "rank.waiting": "Waiting for others — {done}/{total} ready",
    "rank.yourOrder": "Your secret order",
    "rank.yourGuess": "Your guess for {name}",
    "rank.youRank": "You rank · round {round}",
    "rank.round": "Round {round}",
    "rank.youHint": "Lock in your real order — everyone else will guess it.",
    "rank.guessHint": "Guess the order {name} chose.",
    "rank.dragHint": "Drag to sort — top is #1. Tap a card to enlarge.",
    "rank.drag": "Drag to reorder",
    "rank.lock": "Lock in order",
    "rank.guess": "Lock in guess",
    "rank.ready": "{done}/{total} players ready",

    "reveal.round": "Round {round} · Results",
    "reveal.answer": "{name}'s real order",
    "reveal.guesses": "How everyone guessed",
    "reveal.you": "(you)",
    "reveal.noGuessers": "No guessers this round.",
    "reveal.yours": "Your result",
    "reveal.youRanked": "You chose the order",
    "reveal.board": "Overall ranking",
    "reveal.ranked": "ranks",
    "reveal.next": "Next round",
    "reveal.end": "End game",
    "reveal.waitHost": "Waiting for the host to continue…",
    "reveal.drumroll": "Drumroll… 🥁",
    "reveal.skip": "Skip",
    "reveal.bestGuesser": "Best guesser this round",
    "reveal.bestScore": "{n} of {total} in the right spot",
    "reveal.perfect": "Perfect!",
    "reveal.perfectNote": "Every card in the right spot. Flawless!",
    "reveal.rightOf": "{n} of {total} in the right spot",
    "host.away": "The host is away.",
    "host.claim": "Take over as host",
    "host.chooserAway": "{name} is away.",
    "host.skip": "Skip this round",

    "over.subtitle": "Final scores · {rounds} rounds",
    "over.yours": "Your result",
    "over.overall": "Overall ranking",
    "over.winner": "Most in sync",
    "over.points": "{score} points",
    "over.you": "(you)",
    "over.again": "Play again",
    "over.leave": "Leave room",

    "light.close": "Close",
    "light.zoomHint": "Pinch or drag to zoom · double-tap to reset · tap outside to close",
    "light.tapClose": "Tap anywhere to close",

    "net.connecting": "Connecting…",
    "net.reconnecting": "Reconnecting…",
    "net.closed": "Disconnected",

    "deck.pizza.name": "Pizza toppings",
    "deck.pizza.prompt": "Rank these pizza toppings from best to worst",
    "deck.pizza.pepperoni": "Pepperoni",
    "deck.pizza.mushroom": "Mushrooms",
    "deck.pizza.pineapple": "Pineapple",
    "deck.pizza.pepper": "Peppers",
    "deck.pizza.cheese": "Extra cheese",

    "deck.animals.name": "Animals",
    "deck.animals.prompt": "Rank these animals from favorite to least favorite",
    "deck.animals.dog": "Dog",
    "deck.animals.cat": "Cat",
    "deck.animals.fish": "Fish",
    "deck.animals.snake": "Snake",
    "deck.animals.parrot": "Parrot",

    "deck.weekend.name": "Weekend vibes",
    "deck.weekend.prompt": "Rank these from the perfect weekend to the worst",
    "deck.weekend.beach": "Beach day",
    "deck.weekend.game": "Gaming",
    "deck.weekend.hike": "Hiking",
    "deck.weekend.party": "Party",
    "deck.weekend.sleep": "Sleeping in",

    "deck.breakfast.name": "Breakfast",
    "deck.breakfast.prompt": "Rank these breakfasts from best to worst",
    "deck.breakfast.pancakes": "Pancakes",
    "deck.breakfast.eggs": "Eggs",
    "deck.breakfast.cereal": "Cereal",
    "deck.breakfast.bacon": "Bacon",
    "deck.breakfast.fruit": "Fruit",

    "deck.superpowers.name": "Superpowers",
    "deck.superpowers.prompt": "Rank these superpowers from most wanted to least",
    "deck.superpowers.fly": "Flying",
    "deck.superpowers.invis": "Invisibility",
    "deck.superpowers.time": "Time travel",
    "deck.superpowers.strong": "Super strength",
    "deck.superpowers.mind": "Mind reading",

    "deck.vacation.name": "Dream trip",
    "deck.vacation.prompt": "Rank these trips from dream to nightmare",
    "deck.vacation.paris": "Paris",
    "deck.vacation.tokyo": "Tokyo",
    "deck.vacation.safari": "Safari",
    "deck.vacation.ski": "Ski trip",
    "deck.vacation.cruise": "Cruise",

    "pin.searchTitle": "From Pinterest search",
    "pin.count": "{count} pictures from Pinterest",
    "pin.selectAll": "Select all ({count})",
    "pin.clearAll": "Clear selection",
    "pin.boardTitle": "From a Pinterest board",
    "pin.boardHint": "Paste a link to a public board. Its pictures become their own deck.",
    "pin.boardPlaceholder": "https://www.pinterest.com/name/board/",
    "pin.boardAdd": "Create deck from this board",
    "pin.boardWorking": "Loading the board…",
    "pin.boardBad": "Paste a link to a public Pinterest board, not a single pin.",
    "pin.boardEmpty": "That board has no public pictures, or it is private.",
    "account.homeLabel": "Log in",
    "account.compact": "Make an account to save your decks",
    "account.blurb": "Save decks you create, play them again later, or share them.",
    "account.title": "Account",
    "account.email": "you@email.com",
    "account.code": "Code",
    "account.send": "Add email",
    "account.login": "Log in",
    "account.logout": "Log out",
    "account.signedIn": "Signed in as {email}",
    "account.sent": "An email was sent. Enter the code below. It expires in 10 minutes.",
    "account.devCode": "No email server on this computer, so your code is {code}.",
    "account.invalid": "That code didn't work. Request a new one.",
    "account.badEmail": "Enter a valid email.",
    "account.failed": "Couldn't send the code.",
    "account.library": "Saved on your account",
    "account.libraryHint": "Decks you saved earlier. Add one to this game, or share it by email.",
    "account.shared": "Shared with you",
    "account.save": "Save",
    "account.saved": "Saved to your account",
    "account.saveFailed": "Couldn't save that deck. Pictures need to be uploaded first.",
    "account.saveSelected": "Save {count} to my account",
    "account.use": "Play with this deck",
    "account.share": "Share",
    "account.sharePlaceholder": "friend@email.com",
    "account.added": "Deck added to this game",
    "account.empty": "No saved decks yet.",
    "account.delete": "Delete",
  },
  de: {
    "home.tagline":
      "Das Partyspiel darüber, wie gut ihr euch kennt. Eine Person ordnet heimlich – die anderen erraten ihre Reihenfolge.",
    "home.taglineAccent": "Sei sympathisch.",
    "home.name": "wähle deinen Namen:",
    "home.namePlaceholder": "dein Name",
    "home.host": "Spiel hosten",
    "home.join": "Spiel beitreten",
    "home.code": "Raum-Code",
    "home.joinSubmit": "Beitreten",
    "home.back": "Zurück",
    "home.langLabel": "Sprache",

    "game.joining": "Trete Raum {code} bei…",

    "lobby.leave": "Verlassen",
    "lobby.code": "Raum-Code",
    "lobby.copied": "Kopiert",
    "lobby.copy": "Code kopieren",
    "lobby.players": "Spieler",
    "lobby.you": "(du)",
    "lobby.host": "Gastgeber",
    "lobby.away": "Weg",
    "lobby.waitingPlayers": "Warte auf Spieler…",
    "lobby.start": "Spiel starten",
    "lobby.needPlayers": "Mindestens 2 Spieler nötig – einer ordnet, die anderen raten.",
    "lobby.needDeck": "Füge ein Deck mit mindestens 5 Karten hinzu.",
    "lobby.waitHost": "Warte, bis der Gastgeber startet…",

    "deck.done": "Fertig",
    "deck.addPhotos": "Fotos hinzufügen",
    "deck.uploading": "Fotos werden hochgeladen… {done}/{total}",
    "deck.cardCount": "{count} Karten",
    "deck.needFiveInline": "· mind. 5 zum Spielen",
    "deck.label": "Bezeichnung",
    "deck.empty": "Noch keine Karten – füge Fotos hinzu.",
    "deck.mineTitle": "Meine Decks",
    "deck.mineHint": "Decks in diesem Spiel. Tippe eines an, um es für die nächste Runde zu nutzen.",
    "deck.createTitle": "Neue Decks erstellen",
    "deck.createHint": "Fotos vom Handy, eine Pinterest-Suche, eine öffentliche Pinnwand oder ein Emoji-Deck.",
    "deck.title": "Decks",
    "deck.tapActive": "tippen für aktives Deck",
    "deck.addEmoji": "Aus Text oder Emoji",
    "deck.scenarios": "Fertige Szenarien",
    "deck.customHint": "Eigenes Deck bauen",
    "deck.customName": "Deck-Name",
    "deck.customNamePlaceholder": "Deck-Name",
    "deck.customEmoji": "Emoji",
    "deck.customText": "Karten hinzufügen",
    "deck.customTextPlaceholder": "Karten hinzufügen",
    "deck.customAddCard": "Hinzufügen",
    "deck.edit": "Bearbeiten",
    "deck.customCreate": "Deck erstellen ({count})",
    "deck.photos": "Aus deinen Fotos",
    "deck.photosHint": "Aus deiner Fotobibliothek hinzufügen, je mehr desto besser.",
    "deck.fromGallery": "Fotos auswählen",
    "deck.photoChosen": "{count} Fotos",
    "deck.photoMore": "Weitere Fotos",
    "deck.photoCreate": "Deck erstellen",
    "deck.photoName": "Foto-Deck {n}",
    "deck.needFive": "Mind. 5 Karten zum Spielen",

    "pin.title": "Pinterest",
    "pin.keyword": "Stichwort",
    "pin.placeholder": "z. B. Blume",
    "pin.search": "Suchen",
    "pin.searching": "Suche…",
    "pin.selected": "{count} ausgewählt",
    "pin.create": "Deck aus Auswahl erstellen",
    "pin.add": "Auswahl zu diesem Deck",
    "pin.adding": "Bilder werden gespeichert… {done}/{total}",
    "pin.empty": "Keine Bilder zu diesem Stichwort.",
    "pin.auth":
      "Pinterest hat das Zugangs-Token abgelehnt. Der Testzugang ist vielleicht noch nicht frei, oder das Token ist abgelaufen.",
    "pin.missing": "Pinterest ist auf dem Server noch nicht eingerichtet.",
    "pin.failed": "Die Pinterest-Suche ist fehlgeschlagen. Versuch es gleich noch einmal.",
    "pin.limited": "Zu viele Suchen. Warte eine Minute und versuch es erneut.",
    "pin.account":
      "Das sind Pins vom verbundenen Pinterest-Konto. Die öffentliche Stichwortsuche geht, sobald Pinterest sie für diese App freischaltet.",
    "pin.deckName": "Pinterest: {query}",

    "qr.scanHint": "Zum Beitreten scannen · zum Vergrößern tippen",
    "qr.scan": "Zum Beitreten scannen",
    "qr.close": "Irgendwo tippen zum Schließen",

    "prompt.waitTitle": "Mach dich bereit…",
    "prompt.waitBody":
      "{name} ordnet diese Runde und wählt Frage und Karten. Du errätst die Reihenfolge. Runde {round}.",
    "prompt.someone": "Jemand",
    "prompt.youRank": "Runde {round} · Du ordnest",
    "prompt.youHint": "Wähle eine Frage und ein Deck – die anderen erraten deine geheime Reihenfolge.",
    "prompt.label": "Frage",
    "prompt.placeholder": "Sortiere diese von am besten bis am schlechtesten…",
    "prompt.deck": "Deck",
    "prompt.cards": "Karten dieser Runde",
    "prompt.shuffle": "Neu mischen",
    "prompt.random": "Oder eine zufällige Frage erzeugen",
    "prompt.start": "Runde starten",
    "prompt.needPrompt": "Schreibe eine Frage, um zu starten.",

    "rank.locked": "Festgelegt!",
    "rank.waiting": "Warte auf andere — {done}/{total} bereit",
    "rank.yourOrder": "Deine geheime Reihenfolge",
    "rank.yourGuess": "Dein Tipp für {name}",
    "rank.youRank": "Du ordnest · Runde {round}",
    "rank.round": "Runde {round}",
    "rank.youHint": "Lege deine echte Reihenfolge fest – die anderen raten sie.",
    "rank.guessHint": "Errate, wie {name} sortiert hat.",
    "rank.dragHint": "Ziehen zum Sortieren — oben ist #1. Karte antippen zum Vergrößern.",
    "rank.drag": "Zum Sortieren ziehen",
    "rank.lock": "Reihenfolge festlegen",
    "rank.guess": "Tipp abgeben",
    "rank.ready": "{done}/{total} Spieler bereit",

    "reveal.round": "Runde {round} · Auflösung",
    "reveal.answer": "{name}s echte Reihenfolge",
    "reveal.guesses": "So haben alle getippt",
    "reveal.you": "(du)",
    "reveal.noGuessers": "Keine Ratenden diese Runde.",
    "reveal.yours": "Dein Ergebnis",
    "reveal.youRanked": "Du hast die Reihenfolge gewählt",
    "reveal.board": "Gesamtrangliste",
    "reveal.ranked": "ordnet",
    "reveal.next": "Nächste Runde",
    "reveal.end": "Spiel beenden",
    "reveal.waitHost": "Warte, bis der Gastgeber weitermacht…",
    "reveal.drumroll": "Trommelwirbel… 🥁",
    "reveal.skip": "Überspringen",
    "reveal.bestGuesser": "Beste Rater dieser Runde",
    "reveal.bestScore": "{n} von {total} am richtigen Platz",
    "reveal.perfect": "Perfekt!",
    "reveal.perfectNote": "Jede Karte am richtigen Platz. Makellos!",
    "reveal.rightOf": "{n} von {total} am richtigen Platz",
    "host.away": "Der Gastgeber ist weg.",
    "host.claim": "Gastgeber werden",
    "host.chooserAway": "{name} ist weg.",
    "host.skip": "Runde überspringen",

    "over.subtitle": "Endergebnis · {rounds} Runden",
    "over.yours": "Dein Ergebnis",
    "over.overall": "Gesamtrangliste",
    "over.winner": "Am sympathischsten",
    "over.points": "{score} Punkte",
    "over.you": "(du)",
    "over.again": "Nochmal spielen",
    "over.leave": "Raum verlassen",

    "light.close": "Schließen",
    "light.zoomHint":
      "Zum Zoomen ziehen · Doppeltippen zum Zurücksetzen · außen tippen zum Schließen",
    "light.tapClose": "Irgendwo tippen zum Schließen",

    "net.connecting": "Verbinde…",
    "net.reconnecting": "Verbinde neu…",
    "net.closed": "Getrennt",

    "deck.pizza.name": "Pizza-Beläge",
    "deck.pizza.prompt": "Sortiere diese Pizza-Beläge von am besten bis am schlechtesten",
    "deck.pizza.pepperoni": "Salami",
    "deck.pizza.mushroom": "Champignons",
    "deck.pizza.pineapple": "Ananas",
    "deck.pizza.pepper": "Paprika",
    "deck.pizza.cheese": "Extra Käse",

    "deck.animals.name": "Tiere",
    "deck.animals.prompt": "Sortiere diese Tiere vom liebsten zum unliebsten",
    "deck.animals.dog": "Hund",
    "deck.animals.cat": "Katze",
    "deck.animals.fish": "Fisch",
    "deck.animals.snake": "Schlange",
    "deck.animals.parrot": "Papagei",

    "deck.weekend.name": "Wochenend-Vibes",
    "deck.weekend.prompt": "Sortiere vom perfekten zum schlimmsten Wochenende",
    "deck.weekend.beach": "Strandtag",
    "deck.weekend.game": "Zocken",
    "deck.weekend.hike": "Wandern",
    "deck.weekend.party": "Party",
    "deck.weekend.sleep": "Ausschlafen",

    "deck.breakfast.name": "Frühstück",
    "deck.breakfast.prompt": "Sortiere diese Frühstücke von am besten bis am schlechtesten",
    "deck.breakfast.pancakes": "Pfannkuchen",
    "deck.breakfast.eggs": "Eier",
    "deck.breakfast.cereal": "Müsli",
    "deck.breakfast.bacon": "Speck",
    "deck.breakfast.fruit": "Obst",

    "deck.superpowers.name": "Superkräfte",
    "deck.superpowers.prompt": "Sortiere diese Superkräfte von am begehrtesten bis am wenigsten",
    "deck.superpowers.fly": "Fliegen",
    "deck.superpowers.invis": "Unsichtbarkeit",
    "deck.superpowers.time": "Zeitreise",
    "deck.superpowers.strong": "Superkraft",
    "deck.superpowers.mind": "Gedankenlesen",

    "deck.vacation.name": "Traumurlaub",
    "deck.vacation.prompt": "Sortiere diese Reiseziele vom Traum zum Albtraum",
    "deck.vacation.paris": "Paris",
    "deck.vacation.tokyo": "Tokio",
    "deck.vacation.safari": "Safari",
    "deck.vacation.ski": "Skiurlaub",
    "deck.vacation.cruise": "Kreuzfahrt",

    "pin.searchTitle": "Aus der Pinterest-Suche",
    "pin.count": "{count} Bilder von Pinterest",
    "pin.selectAll": "Alle auswählen ({count})",
    "pin.clearAll": "Auswahl aufheben",
    "pin.boardTitle": "Von einer Pinterest-Pinnwand",
    "pin.boardHint": "Link zu einer öffentlichen Pinnwand einfügen. Daraus wird ein eigenes Deck.",
    "pin.boardPlaceholder": "https://www.pinterest.com/name/board/",
    "pin.boardAdd": "Deck aus dieser Pinnwand",
    "pin.boardWorking": "Pinnwand wird geladen…",
    "pin.boardBad": "Bitte den Link einer öffentlichen Pinnwand, nicht eines einzelnen Pins.",
    "pin.boardEmpty": "Diese Pinnwand hat keine öffentlichen Bilder, oder sie ist privat.",
    "account.homeLabel": "Anmelden",
    "account.compact": "Konto anlegen, um deine Decks zu speichern",
    "account.blurb": "Speichere Decks, die du erstellt hast, spiel sie später nochmal oder teile sie.",
    "account.title": "Konto",
    "account.email": "du@email.de",
    "account.code": "Code",
    "account.send": "E-Mail hinzufügen",
    "account.login": "Anmelden",
    "account.logout": "Abmelden",
    "account.signedIn": "Angemeldet als {email}",
    "account.sent": "Eine E-Mail wurde gesendet. Gib den Code unten ein. Er gilt 10 Minuten.",
    "account.devCode": "Hier ist kein E-Mail-Server eingerichtet, dein Code ist {code}.",
    "account.invalid": "Der Code hat nicht gepasst. Fordere einen neuen an.",
    "account.badEmail": "Bitte eine gültige E-Mail eingeben.",
    "account.failed": "Der Code konnte nicht verschickt werden.",
    "account.library": "Auf deinem Konto gespeichert",
    "account.libraryHint": "Decks, die du früher gespeichert hast. Füge eines diesem Spiel hinzu oder teile es per E-Mail.",
    "account.shared": "Mit dir geteilt",
    "account.save": "Speichern",
    "account.saved": "Im Konto gespeichert",
    "account.saveFailed": "Deck konnte nicht gespeichert werden. Bilder müssen zuerst hochgeladen sein.",
    "account.saveSelected": "{count} in mein Konto speichern",
    "account.use": "Mit diesem Deck spielen",
    "account.share": "Teilen",
    "account.sharePlaceholder": "freund@email.de",
    "account.added": "Deck zu diesem Spiel hinzugefügt",
    "account.empty": "Noch keine gespeicherten Decks.",
    "account.delete": "Löschen",
  },
};

export function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "de") return saved;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || "de").toLowerCase();
  return nav.startsWith("de") ? "de" : "en";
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

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const initial = detectLang();
    document.documentElement.lang = initial;
    return initial;
  });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const api = useMemo(() => {
    function setLang(next) {
      if (next !== "en" && next !== "de") return;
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
