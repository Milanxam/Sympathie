import { COUNTRY_FLAGS } from "./countries.js";
import { translate } from "./i18n.js";
import { COUTURE_SHOE_FILES, COUTURE_SHOES_ID } from "./coutureShoes.js";

// Built-in emoji decks and prompt suggestions. Card ids on the built-in decks
// stay stable. Copies the host adds get fresh ids so two copies don't collide.

let idCounter = 0;
export function newId(prefix = "c") {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}
export function newCardId() {
  return newId("c");
}

export const DECK_CARD_FREE = 100;
export const DECK_CARD_MAX = 250;

export function deckCardLimit(premium) {
  return premium ? DECK_CARD_MAX : DECK_CARD_FREE;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function drawCards(deck, n = 5) {
  return shuffle(deck?.cards || []).slice(0, n);
}

export const PEOPLE_DECK_ID = "lobby-people";
export const MAX_ROUND_CARDS = 12;
// Countries uses every Unicode country flag, which is more than the old 200-card cap.
export const MAX_DECK_CARDS = 300;
export const MAX_DECK_REROLLS = 3;

function cardKey(card) {
  return card?.id || card?.src || card?.label || "";
}

export const CLASSIC_RANK_MIN = 2;
export const CLASSIC_RANK_MAX = 5;
export const CLASSIC_RANK_DEFAULT = 5;

function handSizeForDeck(deck, count = CLASSIC_RANK_DEFAULT) {
  const n = deck?.cards?.length || 0;
  if (isPeopleDeck(deck)) return Math.min(MAX_ROUND_CARDS, n);
  const wanted = Math.min(CLASSIC_RANK_MAX, Math.max(CLASSIC_RANK_MIN, Number(count) || CLASSIC_RANK_DEFAULT));
  return Math.min(wanted, n);
}

// Deals from a shuffled pile and only recycles after every card has been shown.
// A 50-card deck therefore yields 10 disjoint hands of 5 before any image repeats.
export function createDeckDealer(deck, count = CLASSIC_RANK_DEFAULT) {
  const pool = (deck?.cards || []).filter(Boolean);
  const size = handSizeForDeck(deck, count);
  let unused = shuffle(pool);
  const seen = new Set();

  function unusedOpen(blocked) {
    return unused.filter((card) => !blocked.has(cardKey(card)));
  }

  function recycle(blocked) {
    unused = shuffle(
      pool.filter((card) => {
        const key = cardKey(card);
        return seen.has(key) && !blocked.has(key);
      })
    );
  }

  function take(count, blockedIds) {
    const out = [];
    const blocked = new Set(blockedIds);
    while (out.length < count) {
      if (!unusedOpen(blocked).length) recycle(blocked);
      if (!unusedOpen(blocked).length) recycle(new Set(out.map(cardKey)));
      const next = unusedOpen(blocked)[0] || unused.find((card) => !out.some((shown) => cardKey(shown) === cardKey(card)));
      if (!next) break;
      unused = unused.filter((card) => card !== next);
      out.push(next);
      const key = cardKey(next);
      blocked.add(key);
      seen.add(key);
    }
    return out;
  }

  return {
    deal(avoidIds = []) {
      return take(size, avoidIds);
    },
    replace(hand, index) {
      const current = hand?.[index];
      if (!current) return hand;
      const avoid = (hand || []).map(cardKey);
      const [next] = take(1, avoid);
      if (!next || cardKey(next) === cardKey(current)) return hand;
      const copy = hand.slice();
      copy[index] = next;
      return copy;
    },
    canReplace(hand) {
      const held = new Set((hand || []).map(cardKey));
      return pool.some((card) => !held.has(cardKey(card)));
    },
  };
}

const PERSON_EMOJIS = ["🧑", "👩", "👨", "🧒", "👵", "👴", "🧔", "👱", "🧕", "👲", "👸", "🤴"];

export function isPeopleDeck(deck) {
  return deck?.id === PEOPLE_DECK_ID;
}

export function deckPlayable(deck) {
  const n = deck?.cards?.length || 0;
  if (isPeopleDeck(deck)) return n >= 2 && n <= MAX_ROUND_CARDS;
  return n >= 5;
}

/** How many cards a classic round uses. People decks still use every seated player. */
export function cardsForRound(deck, count = CLASSIC_RANK_DEFAULT) {
  return createDeckDealer(deck, count).deal();
}

export function lobbyPeopleCards(players, lang) {
  return peopleDeckFromPlayers(players, lang).cards.map((card) => ({
    ...card,
    id: newId("c"),
  }));
}

export function peopleDeckFromPlayers(players, lang) {
  const list = (players || []).filter((p) => p && p.id).slice(0, MAX_ROUND_CARDS);
  return {
    id: PEOPLE_DECK_ID,
    icon: "👥",
    name: translate(lang, "deck.people"),
    prompt: translate(lang, "deck.peoplePrompt"),
    cards: list.map((p, i) => ({
      id: `person_${p.id}`.slice(0, 80),
      type: "emoji",
      emoji: PERSON_EMOJIS[i % PERSON_EMOJIS.length],
      label: p.name || translate(lang, "prompt.someone"),
    })),
  };
}

export function withoutPeopleDeck(decks) {
  return (decks || []).filter((deck) => deck && deck.id !== PEOPLE_DECK_ID);
}

// One built-in deck: animal faces and creatures. Each round still draws 5.
const ANIMALS = [
  ["animal-dog", "🐶", "Dog", "Hund"],
  ["animal-cat", "🐱", "Cat", "Katze"],
  ["animal-mouse", "🐭", "Mouse", "Maus"],
  ["animal-hamster", "🐹", "Hamster", "Hamster"],
  ["animal-rabbit", "🐰", "Rabbit", "Hase"],
  ["animal-fox", "🦊", "Fox", "Fuchs"],
  ["animal-bear", "🐻", "Bear", "Bär"],
  ["animal-panda", "🐼", "Panda", "Panda"],
  ["animal-polar", "🐻‍❄️", "Polar bear", "Eisbär"],
  ["animal-koala", "🐨", "Koala", "Koala"],
  ["animal-tiger", "🐯", "Tiger", "Tiger"],
  ["animal-lion", "🦁", "Lion", "Löwe"],
  ["animal-cow", "🐮", "Cow", "Kuh"],
  ["animal-pig", "🐷", "Pig", "Schwein"],
  ["animal-frog", "🐸", "Frog", "Frosch"],
  ["animal-monkey", "🐵", "Monkey", "Affe"],
  ["animal-chicken", "🐔", "Chicken", "Huhn"],
  ["animal-penguin", "🐧", "Penguin", "Pinguin"],
  ["animal-bird", "🐦", "Bird", "Vogel"],
  ["animal-chick", "🐤", "Chick", "Küken"],
  ["animal-duck", "🦆", "Duck", "Ente"],
  ["animal-eagle", "🦅", "Eagle", "Adler"],
  ["animal-owl", "🦉", "Owl", "Eule"],
  ["animal-bat", "🦇", "Bat", "Fledermaus"],
  ["animal-wolf", "🐺", "Wolf", "Wolf"],
  ["animal-boar", "🐗", "Boar", "Wildschwein"],
  ["animal-horse", "🐴", "Horse", "Pferd"],
  ["animal-unicorn", "🦄", "Unicorn", "Einhorn"],
  ["animal-bee", "🐝", "Bee", "Biene"],
  ["animal-bug", "🐛", "Caterpillar", "Raupe"],
  ["animal-butterfly", "🦋", "Butterfly", "Schmetterling"],
  ["animal-snail", "🐌", "Snail", "Schnecke"],
  ["animal-ladybug", "🐞", "Ladybug", "Marienkäfer"],
  ["animal-ant", "🐜", "Ant", "Ameise"],
  ["animal-mosquito", "🦟", "Mosquito", "Mücke"],
  ["animal-cricket", "🦗", "Cricket", "Grille"],
  ["animal-spider", "🕷️", "Spider", "Spinne"],
  ["animal-scorpion", "🦂", "Scorpion", "Skorpion"],
  ["animal-turtle", "🐢", "Turtle", "Schildkröte"],
  ["animal-snake", "🐍", "Snake", "Schlange"],
  ["animal-lizard", "🦎", "Lizard", "Eidechse"],
  ["animal-octopus", "🐙", "Octopus", "Oktopus"],
  ["animal-squid", "🦑", "Squid", "Tintenfisch"],
  ["animal-shrimp", "🦐", "Shrimp", "Garnele"],
  ["animal-lobster", "🦞", "Lobster", "Hummer"],
  ["animal-crab", "🦀", "Crab", "Krabbe"],
  ["animal-blowfish", "🐡", "Blowfish", "Kugelfisch"],
  ["animal-tropical", "🐠", "Tropical fish", "Tropenfisch"],
  ["animal-fish", "🐟", "Fish", "Fisch"],
  ["animal-dolphin", "🐬", "Dolphin", "Delfin"],
  ["animal-whale", "🐳", "Whale", "Wal"],
  ["animal-shark", "🦈", "Shark", "Hai"],
  ["animal-crocodile", "🐊", "Crocodile", "Krokodil"],
  ["animal-leopard", "🐆", "Leopard", "Leopard"],
  ["animal-zebra", "🦓", "Zebra", "Zebra"],
  ["animal-gorilla", "🦍", "Gorilla", "Gorilla"],
  ["animal-orangutan", "🦧", "Orangutan", "Orang-Utan"],
  ["animal-elephant", "🐘", "Elephant", "Elefant"],
  ["animal-hippo", "🦛", "Hippo", "Nilpferd"],
  ["animal-rhino", "🦏", "Rhino", "Nashorn"],
  ["animal-camel", "🐪", "Camel", "Kamel"],
  ["animal-giraffe", "🦒", "Giraffe", "Giraffe"],
  ["animal-kangaroo", "🦘", "Kangaroo", "Känguru"],
  ["animal-ox", "🐂", "Ox", "Ochse"],
  ["animal-goat", "🐐", "Goat", "Ziege"],
  ["animal-sheep", "🐑", "Sheep", "Schaf"],
  ["animal-deer", "🦌", "Deer", "Hirsch"],
  ["animal-poodle", "🐩", "Poodle", "Pudel"],
  ["animal-rooster", "🐓", "Rooster", "Hahn"],
  ["animal-turkey", "🦃", "Turkey", "Truthahn"],
  ["animal-peacock", "🦚", "Peacock", "Pfau"],
  ["animal-parrot", "🦜", "Parrot", "Papagei"],
  ["animal-swan", "🦢", "Swan", "Schwan"],
  ["animal-flamingo", "🦩", "Flamingo", "Flamingo"],
  ["animal-dove", "🕊️", "Dove", "Taube"],
  ["animal-rat", "🐀", "Rat", "Ratte"],
  ["animal-chipmunk", "🐿️", "Chipmunk", "Streifenhörnchen"],
  ["animal-hedgehog", "🦔", "Hedgehog", "Igel"],
  ["animal-otter", "🦦", "Otter", "Otter"],
  ["animal-sloth", "🦥", "Sloth", "Faultier"],
  ["animal-skunk", "🦨", "Skunk", "Stinktier"],
  ["animal-badger", "🦡", "Badger", "Dachs"],
  ["animal-llama", "🦙", "Llama", "Lama"],
  ["animal-raccoon", "🦝", "Raccoon", "Waschbär"],
  ["animal-seal", "🦭", "Seal", "Robbe"],
  ["animal-beaver", "🦫", "Beaver", "Biber"],
  ["animal-bison", "🦬", "Bison", "Bison"],
  ["animal-mammoth", "🦣", "Mammoth", "Mammut"],
  ["animal-sauropod", "🦕", "Sauropod", "Langhalsdino"],
  ["animal-trex", "🦖", "T-Rex", "T-Rex"],
  ["animal-dragon", "🐉", "Dragon", "Drache"],
  ["animal-paw", "🐾", "Paw prints", "Pfoten"],
];

const LEGACY_DECK_IDS = new Set([
  "pizza",
  "weekend",
  "breakfast",
  "places",
  "superpowers",
  "vacation",
]);

const RETIRED_SCENARIO_IDS = new Set(["weekend", "breakfast", "places"]);

// Broad names on purpose, so the ranker can ask any question about the same cards.
const SCENARIOS = [
  {
    id: "food",
    icon: "🍽️",
    name: ["Food", "Essen"],
    cards: [
      ["food-pizza", "🍕", "Pizza", "Pizza"],
      ["food-burger", "🍔", "Burger", "Burger"],
      ["food-sushi", "🍣", "Sushi", "Sushi"],
      ["food-pasta", "🍝", "Pasta", "Pasta"],
      ["food-taco", "🌮", "Tacos", "Tacos"],
      ["food-salad", "🥗", "Salad", "Salat"],
      ["food-steak", "🥩", "Steak", "Steak"],
      ["food-soup", "🍲", "Soup", "Suppe"],
      ["food-fries", "🍟", "Fries", "Pommes"],
      ["food-ramen", "🍜", "Ramen", "Ramen"],
      ["food-curry", "🍛", "Curry", "Curry"],
      ["food-sandwich", "🥪", "Sandwich", "Sandwich"],
      ["food-ice", "🍦", "Ice cream", "Eis"],
      ["food-chocolate", "🍫", "Chocolate", "Schokolade"],
      ["food-fruit", "🍓", "Fruit", "Obst"],
      ["food-cheese", "🧀", "Cheese", "Käse"],
      ["food-bread", "🍞", "Bread", "Brot"],
      ["food-rice", "🍚", "Rice", "Reis"],
    ],
  },
  {
    id: "countries",
    icon: "🌍",
    name: ["Countries", "Länder"],
    cards: COUNTRY_FLAGS,
  },
  {
    id: "powers",
    icon: "🦸",
    name: ["Powers", "Kräfte"],
    cards: [
      ["sp-fly", "🕊️", "Flying", "Fliegen"],
      ["sp-invis", "👻", "Invisibility", "Unsichtbarkeit"],
      ["sp-time", "⏳", "Time travel", "Zeitreise"],
      ["sp-strong", "💪", "Strength", "Kraft"],
      ["sp-mind", "🧠", "Mind reading", "Gedankenlesen"],
      ["sp-tele", "✨", "Teleporting", "Teleportieren"],
      ["sp-heal", "💚", "Healing", "Heilen"],
      ["sp-speed", "⚡", "Speed", "Geschwindigkeit"],
      ["sp-animals", "🐾", "Talking to animals", "Mit Tieren sprechen"],
      ["sp-luck", "🍀", "Luck", "Glück"],
      ["sp-shape", "🪞", "Shapeshifting", "Gestaltwandeln"],
      ["sp-forever", "♾️", "Living forever", "Ewig leben"],
    ],
  },
  {
    id: "good-situations",
    icon: "🌞",
    name: ["Good situations", "Gute Situationen"],
    cards: [
      ["good-visit", "🚪", "A surprise visit", "Überraschungsbesuch"],
      ["good-win", "🏆", "Winning something", "Etwas gewinnen"],
      ["good-cook", "🍳", "Cooking for friends", "Für Freunde kochen"],
      ["good-reunion", "🤗", "A reunion", "Ein Wiedersehen"],
      ["good-party", "🎂", "A birthday surprise", "Geburtstagsüberraschung"],
      ["good-money", "💰", "Finding money", "Geld finden"],
      ["good-news", "📰", "Good news", "Gute Nachrichten"],
      ["good-day", "🌴", "A free day", "Ein freier Tag"],
      ["good-gift", "🎁", "An unexpected gift", "Ein unerwartetes Geschenk"],
      ["good-laugh", "😂", "Laughing together", "Zusammen lachen"],
      ["good-help", "🤝", "Someone helps you", "Jemand hilft dir"],
      ["good-plans", "✅", "Plans work out", "Pläne gehen auf"],
      ["good-upgrade", "✈️", "A free upgrade", "Ein kostenloses Upgrade"],
      ["good-sleep", "😴", "Waking up rested", "Ausgeschlafen aufwachen"],
      ["good-weather", "☀️", "Perfect weather", "Perfektes Wetter"],
      ["good-song", "🎶", "Your song comes on", "Dein Lied läuft"],
      ["good-compliment", "💐", "A sincere compliment", "Ein ehrliches Kompliment"],
      ["good-pet", "🐶", "Your pet is happy to see you", "Dein Haustier freut sich"],
      ["good-package", "📦", "A package arrives", "Ein Paket kommt an"],
      ["good-sale", "🏷️", "Finding a great deal", "Ein gutes Angebot finden"],
      ["good-photo", "📸", "The perfect photo", "Das perfekte Foto"],
      ["good-tickets", "🎤", "Last-minute tickets", "Tickets in letzter Minute"],
      ["good-picnic", "🧺", "A picnic in the sun", "Picknick in der Sonne"],
      ["good-hug", "🫂", "A long hug", "Eine lange Umarmung"],
      ["good-message", "💌", "A kind message", "Eine liebe Nachricht"],
      ["good-coffee", "☕", "Coffee made just right", "Kaffee genau richtig"],
      ["good-snowday", "❄️", "A snow day", "Ein Schneetag"],
      ["good-promo", "📈", "Good news at work", "Gute Nachricht bei der Arbeit"],
      ["good-home", "🏡", "Coming home", "Nach Hause kommen"],
      ["good-sunrise", "🌅", "Catching the sunrise", "Den Sonnenaufgang sehen"],
      ["good-stars", "✨", "A clear night sky", "Ein klarer Sternenhimmel"],
      ["good-dance", "💃", "Dancing with friends", "Mit Freunden tanzen"],
      ["good-book", "📖", "Finishing a great book", "Ein gutes Buch zu Ende lesen"],
      ["good-goal", "🎯", "Reaching a goal", "Ein Ziel erreichen"],
      ["good-bloom", "🌻", "Something you grew blooming", "Etwas Selbstgezogenes blüht"],
      ["good-bike", "🚲", "A breezy bike ride", "Eine luftige Radtour"],
      ["good-bath", "🛁", "A long bath", "Ein langes Bad"],
      ["good-movie", "🍿", "Movie night", "Filmabend"],
      ["good-toast", "🥂", "A toast with friends", "Anstoßen mit Freunden"],
      ["good-luck", "🍀", "A lucky break", "Eine glückliche Fügung"],
      ["good-smile", "😊", "Making someone smile", "Jemanden zum Lächeln bringen"],
      ["good-quiet", "🕯️", "A quiet evening", "Ein ruhiger Abend"],
      ["good-trip", "🧳", "A trip finally booked", "Eine Reise endlich gebucht"],
      ["good-first", "🥇", "Coming in first", "Erster werden"],
      ["good-idea", "💡", "A brilliant idea", "Eine brillante Idee"],
      ["good-better", "❤️‍🩹", "Feeling better", "Sich besser fühlen"],
      ["good-karaoke", "🎙️", "Nailing karaoke", "Karaoke treffen"],
      ["good-rainbow", "🌈", "Seeing a rainbow", "Einen Regenbogen sehen"],
      ["good-fire", "🔥", "A cozy fire", "Ein gemütliches Feuer"],
      ["good-game", "🎲", "Winning game night", "Den Spieleabend gewinnen"],
    ],
  },
  {
    id: "bad-situations",
    icon: "⛈️",
    name: ["Bad situations", "Schlechte Situationen"],
    cards: [
      ["bad-late", "⏰", "Running late", "Zu spät kommen"],
      ["bad-rain", "🌧️", "Caught in the rain", "In den Regen geraten"],
      ["bad-lost", "🧭", "Getting lost", "Sich verlaufen"],
      ["bad-silence", "🤐", "An awkward silence", "Peinliche Stille"],
      ["bad-power", "🔌", "The power goes out", "Der Strom fällt aus"],
      ["bad-train", "🚆", "Missing the train", "Den Zug verpassen"],
      ["bad-phone", "🪫", "Your phone dies", "Das Handy ist leer"],
      ["bad-traffic", "🚦", "Stuck in traffic", "Im Stau stehen"],
      ["bad-argue", "💢", "A silly argument", "Ein alberner Streit"],
      ["bad-locked", "🔒", "Locked out", "Ausgesperrt sein"],
      ["bad-cancel", "❌", "Plans get cancelled", "Pläne fallen aus"],
      ["bad-spill", "☕", "Spilling something", "Etwas verschütten"],
      ["bad-wifi", "📶", "The wifi drops", "Das WLAN bricht ab"],
      ["bad-alarm", "😴", "Sleeping through the alarm", "Den Wecker verschlafen"],
      ["bad-queue", "🧍", "A long queue", "Eine lange Schlange"],
      ["bad-jacket", "🥶", "Forgetting a jacket", "Die Jacke vergessen"],
      ["bad-burn", "🫠", "Burning dinner", "Das Essen anbrennen"],
      ["bad-bite", "🦟", "A mosquito bite", "Ein Mückenstich"],
      ["bad-stain", "👔", "A stain on your shirt", "Ein Fleck auf dem Hemd"],
      ["bad-wrongmsg", "📧", "Sending the wrong message", "Die falsche Nachricht schicken"],
      ["bad-flat", "🚲", "A flat tire", "Ein platter Reifen"],
      ["bad-noise", "📢", "Loud neighbors", "Laute Nachbarn"],
      ["bad-wait", "⌛", "Waiting forever", "Ewig warten"],
      ["bad-sick", "🤒", "Getting sick", "Krank werden"],
      ["bad-name", "🧠", "Forgetting someone's name", "Einen Namen vergessen"],
      ["bad-trip", "🤕", "Tripping in public", "In der Öffentlichkeit stolpern"],
      ["bad-read", "👀", "Left on read", "Auf gelesen gelassen"],
      ["bad-fly", "🪰", "A fly that will not leave", "Eine Fliege, die nicht geht"],
      ["bad-coldfood", "🧊", "Food gone cold", "Kaltes Essen"],
      ["bad-paper", "🧻", "No toilet paper", "Kein Toilettenpapier"],
      ["bad-charger", "🔋", "No charger", "Kein Ladegerät"],
      ["bad-crowd", "👥", "A packed train", "Ein voller Zug"],
      ["bad-sunburn", "🥵", "Getting sunburned", "Einen Sonnenbrand bekommen"],
      ["bad-keys", "🔑", "Losing your keys", "Die Schlüssel verlieren"],
      ["bad-umbrella", "☔", "No umbrella", "Kein Schirm"],
      ["bad-voice", "😬", "Your voice cracks", "Die Stimme bricht"],
      ["bad-typo", "⌨️", "An embarrassing typo", "Ein peinlicher Tippfehler"],
      ["bad-meeting", "📅", "A useless meeting", "Ein unnötiges Meeting"],
      ["bad-hungry", "🍽️", "Hungry with nothing to eat", "Hungrig und nichts zu essen"],
      ["bad-sneeze", "🤧", "Sneezing at the wrong moment", "Im falschen Moment niesen"],
      ["bad-glass", "🥛", "Knocking over a glass", "Ein Glas umwerfen"],
      ["bad-spoiler", "📺", "A spoiled ending", "Ein gespoilertes Ende"],
      ["bad-password", "🔐", "Forgetting a password", "Ein Passwort vergessen"],
      ["bad-delivery", "📭", "Missing a delivery", "Eine Lieferung verpassen"],
      ["bad-room", "😳", "Walking into the wrong room", "In den falschen Raum gehen"],
      ["bad-blink", "📷", "Blinking in the photo", "Auf dem Foto blinzeln"],
      ["bad-ticket", "🎫", "Losing a ticket", "Ein Ticket verlieren"],
      ["bad-slip", "⛸️", "Slipping on ice", "Auf Eis ausrutschen"],
      ["bad-update", "💻", "A forced update", "Ein Zwangsupdate"],
      ["bad-pocket", "📞", "An accidental pocket call", "Ein versehentlicher Hosentaschenanruf"],
    ],
  },
  {
    id: "night-out",
    icon: "🌙",
    premium: true,
    name: ["Night out", "Abend unterwegs"],
    cards: [
      ["night-karaoke", "🎤", "Karaoke", "Karaoke"],
      ["night-dance", "💃", "Dancing", "Tanzen"],
      ["night-snack", "🍟", "A late snack", "Ein später Snack"],
      ["night-walk", "🌃", "A night walk", "Ein Nachtspaziergang"],
      ["night-games", "🎲", "Late board games", "Brettspiele bis spät"],
      ["night-movie", "🎬", "A late movie", "Ein später Film"],
      ["night-roof", "🏙️", "A rooftop", "Eine Dachterrasse"],
      ["night-bowl", "🎳", "Bowling", "Bowling"],
      ["night-concert", "🎵", "A concert", "Ein Konzert"],
      ["night-stars", "✨", "Stargazing", "Sterne schauen"],
      ["night-cook", "🍳", "Cooking together", "Zusammen kochen"],
      ["night-sleep", "🛋️", "A sleepover", "Eine Übernachtung"],
    ],
  },
  {
    id: "dream-jobs",
    icon: "💼",
    premium: true,
    name: ["Dream jobs", "Traumjobs"],
    cards: [
      ["job-pilot", "✈️", "Pilot", "Pilot"],
      ["job-chef", "👨‍🍳", "Chef", "Koch"],
      ["job-doctor", "🩺", "Doctor", "Arzt"],
      ["job-artist", "🎨", "Artist", "Künstler"],
      ["job-teacher", "📚", "Teacher", "Lehrer"],
      ["job-astro", "🚀", "Astronaut", "Astronaut"],
      ["job-music", "🎸", "Musician", "Musiker"],
      ["job-farm", "🌾", "Farmer", "Bauer"],
      ["job-write", "✍️", "Writer", "Schriftsteller"],
      ["job-sport", "🏅", "Athlete", "Sportler"],
      ["job-science", "🔬", "Scientist", "Wissenschaftler"],
      ["job-guide", "🗺️", "Guide", "Reiseführer"],
    ],
  },
  {
    id: "travel",
    icon: "🧳",
    premium: true,
    name: ["Travel days", "Reisetage"],
    cards: [
      ["trip-train", "🚆", "Train", "Zug"],
      ["trip-plane", "✈️", "Plane", "Flugzeug"],
      ["trip-ferry", "⛴️", "Ferry", "Fähre"],
      ["trip-bike", "🚲", "Bike tour", "Radtour"],
      ["trip-hike", "🥾", "Hiking trail", "Wanderweg"],
      ["trip-bus", "🚌", "City bus", "Stadtbus"],
      ["trip-night", "🌙", "Night train", "Nachtzug"],
      ["trip-road", "🚗", "Road trip", "Roadtrip"],
      ["trip-boat", "⛵", "Boat", "Boot"],
      ["trip-cable", "🚠", "Cable car", "Seilbahn"],
      ["trip-walk", "🚶", "Walking tour", "Stadtführung zu Fuß"],
      ["trip-camp", "🚐", "Camper", "Camper"],
    ],
  },
];

const UK_NATION_NAMES = {
  "GB-ENG": { en: "England", de: "England" },
  "GB-SCT": { en: "Scotland", de: "Schottland" },
  "GB-WLS": { en: "Wales", de: "Wales" },
};

function countryName(region, lang, fallback) {
  if (UK_NATION_NAMES[region]) return UK_NATION_NAMES[region][lang] || UK_NATION_NAMES[region].en;
  if (!region || region.includes("-")) return fallback;
  try {
    const name = new Intl.DisplayNames([lang, "en"], { type: "region" }).of(region);
    if (name && name !== region) return name;
  } catch {
    /* keep the stored English name */
  }
  return fallback;
}

function scenarioCardFromRow(deck, row, lang) {
  const [id, emoji, third, fourth] = row;
  // Country rows are [id, emoji, region, English name]. Other packs keep the
  // older [id, emoji, English, German] shape and take the label from i18n.
  const label =
    deck.id === "countries" ? countryName(third, lang, fourth) : translate(lang, `card.${id}`) || third;
  return { id, type: "emoji", emoji, label };
}

function coutureShoesPreset(lang) {
  return {
    id: COUTURE_SHOES_ID,
    icon: "👠",
    premium: true,
    name: translate(lang, "scenario.couture-shoes"),
    prompt: translate(lang, "prompt.couture-shoes.0"),
    cards: COUTURE_SHOE_FILES.map((file, index) => ({
      id: `couture-${String(index + 1).padStart(2, "0")}`,
      type: "image",
      src: `/uploads/couture/${file}`,
      label: "",
    })),
  };
}

function isScenarioPresetId(id) {
  return id === COUTURE_SHOES_ID || SCENARIOS.some((scenario) => scenario.id === id);
}

export function scenarioDeckPresets(lang) {
  return [
    ...SCENARIOS.map((deck) => ({
      id: deck.id,
      icon: deck.icon,
      premium: Boolean(deck.premium),
      name: translate(lang, `scenario.${deck.id}`),
      prompt: translate(lang, `prompt.${deck.id}.0`),
      cards: deck.cards.map((row) => scenarioCardFromRow(deck, row, lang)),
    })),
    coutureShoesPreset(lang),
  ];
}

function scenarioEmojiKey(cards) {
  return (cards || []).map((card) => (Array.isArray(card) ? card[1] : card?.emoji || "")).join("\n");
}

const SCENARIO_BY_EMOJI = new Map(SCENARIOS.map((scenario) => [scenarioEmojiKey(scenario.cards), scenario.id]));

/** Which ready-made situation pack a saved deck came from, if it is still that pack. */
export function scenarioIdForDeck(deck) {
  if (!deck) return null;
  if (typeof deck.presetId === "string" && isScenarioPresetId(deck.presetId)) {
    return deck.presetId;
  }
  if (isScenarioPresetId(deck.id)) return deck.id;
  if (deck.name === "Pinterest: haute couture shoes" || deck.name === "Pinterest: houte coutrure shoes") {
    return COUTURE_SHOES_ID;
  }
  const cards = deck.cards || [];
  if (cards.length && cards.every((card) => card?.type === "emoji")) {
    const byEmoji = SCENARIO_BY_EMOJI.get(scenarioEmojiKey(cards));
    if (byEmoji) return byEmoji;
  }
  const byName = SCENARIOS.find((scenario) => scenario.name.includes(deck.name));
  return byName?.id || null;
}

/** Built-in animals + scenario packs (not host-made photo/emoji decks). */
export function isPremadeDeck(deck) {
  if (!deck) return false;
  if (deck.id === "animals" || deck.id === PEOPLE_DECK_ID || DECK_PROMPTS[deck.id]) return true;
  return Boolean(scenarioIdForDeck(deck));
}

function premadeKey(deck) {
  if (!deck) return null;
  if (deck.id === "animals" || deck.id === PEOPLE_DECK_ID || DECK_PROMPTS[deck.id]) return deck.id;
  return scenarioIdForDeck(deck);
}

/** The icon shown next to a deck. Custom decks keep no icon unless one was saved. */
export function deckIcon(deck) {
  if (!deck) return "";
  if (deck.icon) return deck.icon;
  if (deck.id === "animals") return "🐾";
  if (deck.id === PEOPLE_DECK_ID) return "👥";
  const presetId = typeof deck.presetId === "string" ? deck.presetId : "";
  if (presetId) {
    const scenario = SCENARIOS.find((item) => item.id === presetId);
    if (scenario?.icon) return scenario.icon;
  }
  const byId = SCENARIOS.find((item) => item.id === deck.id);
  return byId?.icon || "";
}

export function emojiDeckPresets(lang) {
  return [
    {
      id: "animals",
      icon: "🐾",
      name: translate(lang, "deck.animals.name"),
      prompt: translate(lang, "deck.animals.prompt"),
      cards: ANIMALS.map(([id, emoji, en]) => ({
        id,
        type: "emoji",
        emoji,
        label: translate(lang, `card.${id}`) || en,
      })),
    },
  ];
}

function retiredScenarioDeck(deck) {
  if (!deck) return false;
  if (LEGACY_DECK_IDS.has(deck.id) || RETIRED_SCENARIO_IDS.has(deck.presetId)) return true;
  return false;
}

// Drops the old built-in decks and keeps one full animals deck, plus anything
// the host made themselves (photos, Pinterest).
export function withAnimalsOnly(decks, lang) {
  const animals = builtinLibrary(lang)[0];
  const custom = (decks || []).filter(
    (deck) => deck && deck.id !== "animals" && !retiredScenarioDeck(deck)
  );
  return [animals, ...custom];
}

// A situation deck the host added earlier keeps its ids, and its words follow
// the language chosen on the home screen. Custom photo decks are left alone.
export function localizeLibrary(decks, lang) {
  return withAnimalsOnly(decks, lang).map((deck) => localizeScenarioDeck(deck, lang));
}

function localizeScenarioDeck(deck, lang) {
  const presetId = scenarioIdForDeck(deck);
  if (!presetId) return deck;
  const preset = scenarioDeckPresets(lang).find((item) => item.id === presetId);
  if (!preset) return deck;
  const cards = deck.cards || [];
  const samePack =
    cards.length === preset.cards.length &&
    cards.every((card, i) => card?.type === "emoji" && card.emoji === preset.cards[i].emoji);
  if (!samePack) return { ...deck, presetId };
  return {
    ...deck,
    presetId,
    icon: preset.icon,
    name: preset.name,
    prompt: preset.prompt,
    cards: cards.map((card, i) => ({
      ...card,
      emoji: preset.cards[i].emoji,
      label: preset.cards[i].label,
    })),
  };
}

export function builtinLibrary(lang) {
  return emojiDeckPresets(lang).map((deck) => ({
    id: deck.id,
    icon: deck.icon,
    name: deck.name,
    prompt: deck.prompt,
    cards: deck.cards,
  }));
}

// Generic prompts for custom / photo decks — fit any set of cards.
const GENERIC_PROMPTS = [
  ["Rank from best to worst", "Sortiere von am besten bis am schlechtesten"],
  ["Rank from most underrated to most overrated", "Sortiere von am meisten unterschätzt bis am meisten überbewertet"],
  ["Rank from most overrated to most underrated", "Sortiere von am meisten überbewertet bis am meisten unterschätzt"],
  ["Rank from your favorite to your least favorite", "Sortiere von deinem Liebling bis zu deinem Unliebling"],
  ["Rank from what you would pick first to last", "Sortiere danach, was du zuerst wählen würdest, bis zuletzt"],
  ["Rank from most fun to most boring", "Sortiere von am lustigsten bis am langweiligsten"],
  ["Rank by how much the group likes them", "Sortiere danach, wie sehr die Gruppe sie mag"],
  ["Rank from essential to pointless", "Sortiere von unverzichtbar bis überflüssig"],
  ["Rank from the one you would keep to the one you would skip", "Sortiere von dem, was du behalten würdest, bis zu dem, was du weglässt"],
  ["Rank by who in the group would love it most", "Sortiere danach, wem in der Gruppe es am meisten gefallen würde"],
  ["Rank from most to least like you", "Sortiere von am meisten bis am wenigsten wie du"],
  ["Rank by how much you would want it in your life", "Sortiere danach, wie sehr du es in deinem Leben haben möchtest"],
  ["Rank from your hot take to your safe take", "Sortiere von deiner gewagtesten bis zu deiner sichersten Meinung"],
  ["Rank by what the group would argue about the longest", "Sortiere danach, worüber die Gruppe am längsten streiten würde"],
  ["Rank from most to least embarrassing", "Sortiere von am peinlichsten bis am wenigsten peinlich"],
];

// Deck-specific dice prompts for premade packs.
const DECK_PROMPTS = {
  animals: [
    ["Rank these animals from favorite to least favorite", "Sortiere diese Tiere vom liebsten zum unliebsten"],
    ["Rank from cutest to least cute", "Sortiere von am niedlichsten bis am wenigsten niedlich"],
    ["Rank from most to least likely as a pet", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten als Haustier"],
    ["Rank by who would win in a fair fight", "Sortiere danach, wer einen fairen Kampf gewinnen würde"],
    ["Rank from most to least chaotic roommate", "Sortiere vom chaotischsten bis zum ruhigsten Mitbewohner"],
    ["Rank by how well it would survive a zombie apocalypse", "Sortiere danach, wie gut es eine Zombie-Apokalypse überleben würde"],
  ],
  food: [
    ["Rank these from best to worst tasting", "Sortiere diese von am besten bis am schlechtesten schmeckend"],
    ["Rank from most overrated to most underrated food", "Sortiere von am meisten überbewertet bis am meisten unterschätzt"],
    ["Rank by what you would eat every day", "Sortiere danach, was du jeden Tag essen würdest"],
    ["Rank from most to least likely as your last meal", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten als letzte Mahlzeit"],
    ["Rank by what you would order on a first date", "Sortiere danach, was du bei einem ersten Date bestellen würdest"],
    ["Rank from comfort food to fancy food", "Sortiere von Comfort Food bis Fine Dining"],
  ],
  countries: [
    ["Rank these countries from the one you would visit first to last", "Sortiere diese Länder von dem, das du zuerst besuchen würdest, bis zuletzt"],
    ["Rank by where you would most like to live", "Sortiere danach, wo du am liebsten leben würdest"],
    ["Rank from most to least familiar", "Sortiere von am bekanntesten bis am unbekanntesten"],
    ["Rank by which flag you like most", "Sortiere danach, welche Flagge dir am besten gefällt"],
    ["Rank from the country you know best to the one you know least", "Sortiere vom Land, das du am besten kennst, bis zu dem, das du am wenigsten kennst"],
  ],
  powers: [
    ["Rank these superpowers from most wanted to least", "Sortiere diese Superkräfte von am begehrtesten bis am wenigsten"],
    ["Rank by which power you would trust yourself with", "Sortiere danach, welcher Kraft du dir selbst am meisten vertrauen würdest"],
    ["Rank from most useful day-to-day to least", "Sortiere von am nützlichsten im Alltag bis am nutzlosesten"],
    ["Rank by which power would cause the most chaos", "Sortiere danach, welche Kraft das meiste Chaos anrichten würde"],
    ["Rank from most to least likely to get you into trouble", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten, dich in Schwierigkeiten zu bringen"],
  ],
  "good-situations": [
    ["Rank from happiest to least exciting", "Sortiere von am glücklichsten bis am wenigsten aufregend"],
    ["Rank by what you want to happen most", "Sortiere danach, was du am meisten erleben möchtest"],
    ["Rank from most memorable to most ordinary", "Sortiere von am einprägsamsten bis am alltäglichsten"],
    ["Rank by what would make the best story later", "Sortiere danach, was später die beste Geschichte abgeben würde"],
    ["Rank from most to least likely this year", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten dieses Jahr"],
  ],
  "lobby-people": [
    ["Rank the people here from who you know best to who you know least", "Sortiere die Leute hier von am besten bekannt bis am wenigsten bekannt"],
    ["Rank who you would call first to who you would call last", "Sortiere, wen du zuerst anrufen würdest, bis zuletzt"],
    ["Rank from most to least like you", "Sortiere von am meisten bis am wenigsten wie du"],
    ["Rank who would survive a zombie night best to worst", "Sortiere, wer eine Zombie-Nacht am besten bis am schlechtesten überstehen würde"],
    ["Rank from the funniest to the most serious person here", "Sortiere von der lustigsten bis zur ernstesten Person hier"],
  ],
  "night-out": [
    ["Rank these nights from the one you want most to least", "Sortiere diese Abende vom gewünschtesten zum unbeliebtesten"],
    ["Rank from most to least fun with this group", "Sortiere von am lustigsten bis am wenigsten lustig mit dieser Gruppe"],
    ["Rank by what you would actually do tonight", "Sortiere danach, was du heute Abend wirklich machen würdest"],
    ["Rank these nights from the one you would brag about to the one you would deny", "Sortiere diese Abende von dem, mit dem du angeben würdest, bis zu dem, den du abstreiten würdest"],
    ["If you had to spend every Friday night the same way for a year, rank these from the one you would keep to the one you would drop", "Wenn du ein Jahr lang jeden Freitagabend gleich verbringen müsstest, sortiere diese Abende von dem, den du behalten würdest, bis zu dem, den du streichen würdest"],
    ["If you had to plan the group's last night in town, rank these from the one you would book to the one you would skip", "Wenn du den letzten Abend der Gruppe in der Stadt planen müsstest, sortiere diese von dem, den du buchen würdest, bis zu dem, den du auslassen würdest"],
    ["If one of these had to become your signature night, rank these from the one you would claim to the one you would deny", "Wenn einer davon dein typischer Abend werden müsste, sortiere diese von dem, den du für dich beanspruchen würdest, bis zu dem, den du abstreiten würdest"],
    ["If you had to pick the night you would still talk about next year, rank these from most to least memorable", "Wenn du den Abend wählen müsstest, über den du nächstes Jahr noch reden würdest, sortiere diese vom einprägsamsten zum vergesslichsten"],
  ],
  "dream-jobs": [
    ["Rank these jobs from the one you want most to least", "Sortiere diese Jobs vom gewünschtesten zum unbeliebtesten"],
    ["Rank by who in the group would suit the job", "Sortiere danach, wer in der Gruppe zu dem Job passen würde"],
    ["Rank from most to least exciting", "Sortiere von am spannendsten bis am wenigsten spannend"],
    ["Rank these jobs from dinner-party impressive to Monday-morning survivable", "Sortiere diese Jobs von beeindruckend beim Abendessen bis überlebbar am Montagmorgen"],
    ["If you had to do one of these jobs for the rest of your life, rank these from the one you would keep to the one you would quit", "Wenn du einen dieser Jobs für den Rest deines Lebens machen müsstest, sortiere diese von dem, den du behalten würdest, bis zu dem, den du kündigen würdest"],
    ["If you had to pick the job you would trust yourself with on a Monday morning, rank these from most to least trustworthy", "Wenn du den Job wählen müsstest, dem du an einem Montagmorgen selbst vertrauen würdest, sortiere diese von am vertrauenswürdigsten bis am wenigsten"],
    ["If the group had to hire one of these jobs for a week, rank these from the one you would hire first to last", "Wenn die Gruppe eine Woche lang einen dieser Jobs besetzen müsste, sortiere diese von dem, den du zuerst besetzen würdest, bis zuletzt"],
    ["If you had to live with the stories from only one of these jobs, rank these from the best stories to the dullest", "Wenn du nur mit den Geschichten aus einem dieser Jobs leben müsstest, sortiere diese von den besten Geschichten bis zu den langweiligsten"],
  ],
  travel: [
    ["Rank these trips from the one you would take first to last", "Sortiere diese Reisen von der ersten bis zur letzten, die du machen würdest"],
    ["Rank from most to least relaxing", "Sortiere von am entspannendsten bis am anstrengendsten"],
    ["Rank by what this group should plan next", "Sortiere danach, was diese Gruppe als Nächstes planen sollte"],
    ["Rank these trips from the one you would post to the one where someone loses the tickets", "Sortiere diese Reisen von der, die du posten würdest, bis zu der, bei der jemand die Tickets verliert"],
    ["If you had to use one mode of transport for the rest of your life, rank these from the one you would keep to the one you would give up", "Wenn du für den Rest deines Lebens nur ein Verkehrsmittel nutzen dürftest, sortiere diese von dem, das du behalten würdest, bis zu dem, das du aufgeben würdest"],
    ["If you had to circumnavigate the globe, rank these by the mode of transport you would want to rely on most", "Wenn du die Welt umrunden müsstest, sortiere diese danach, auf welches Verkehrsmittel du dich am meisten verlassen wollen würdest"],
    ["If you missed the last train, rank these from the one you would trust to get home to the one you would not", "Wenn du den letzten Zug verpasst hättest, sortiere diese von dem, dem du für den Heimweg vertrauen würdest, bis zu dem, dem du nicht vertrauen würdest"],
    ["If this group had only one travel day left, rank these from the one you would choose to the one you would skip", "Wenn diese Gruppe nur noch einen Reisetag hätte, sortiere diese von dem, den du wählen würdest, bis zu dem, den du auslassen würdest"],
  ],
  "couture-shoes": [
    ["Rank these shoes from the pair you would wear first to last", "Sortiere diese Schuhe von dem Paar, das du zuerst tragen würdest, bis zuletzt"],
    ["Rank from most to least comfortable", "Sortiere von am bequemsten bis am unbequemsten"],
    ["Rank by which pair this group would notice first", "Sortiere danach, welches Paar diese Gruppe zuerst bemerken würde"],
    ["Rank these shoes from the pair you would keep to the pair you would pass on", "Sortiere diese Schuhe von dem Paar, das du behalten würdest, bis zu dem, das du weitergeben würdest"],
    ["If you could wear only one of these pairs for a year, rank them from the one you would choose to the one you would skip", "Wenn du ein Jahr lang nur eines dieser Paare tragen dürftest, sortiere sie von dem, das du wählen würdest, bis zu dem, das du auslassen würdest"],
    ["Rank from the most dressed-up pair to the most everyday pair", "Sortiere vom festlichsten Paar bis zum alltäglichsten"],
    ["Rank by which pair you would pack for a trip with this group", "Sortiere danach, welches Paar du für eine Reise mit dieser Gruppe einpacken würdest"],
    ["If one pair had to be the group's favorite, rank these from most to least likely", "Wenn ein Paar der Favorit der Gruppe werden müsste, sortiere diese von am wahrscheinlichsten bis am unwahrscheinlichsten"],
  ],
  "bad-situations": [
    ["Rank from worst to least bad", "Sortiere von am schlimmsten bis am erträglichsten"],
    ["Rank by how stressful it would feel", "Sortiere danach, wie stressig es sich anfühlen würde"],
    ["Rank from most to least likely to happen to you", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten, dass es dir passiert"],
    ["Rank by how well you would handle it", "Sortiere danach, wie gut du damit klarkommen würdest"],
    ["Rank from most embarrassing to most annoying", "Sortiere von am peinlichsten bis am nervigsten"],
  ],
};

function localizePromptKeys(prefix, count, lang) {
  return Array.from({ length: count }, (_, i) => translate(lang, `${prefix}.${i}`));
}

export function promptSuggestions(lang, deck) {
  const key = premadeKey(deck);
  if (key && DECK_PROMPTS[key]) {
    return localizePromptKeys(`prompt.${key}`, DECK_PROMPTS[key].length, lang);
  }
  if (isPremadeDeck(deck) && deck?.prompt) {
    // Premade with a stored prompt but no pool: still prefer generics + that prompt.
    return [deck.prompt, ...localizePromptKeys("prompt.generic", GENERIC_PROMPTS.length, lang)];
  }
  return localizePromptKeys("prompt.generic", GENERIC_PROMPTS.length, lang);
}

/** Random prompt for the active deck: specific for premade, generic for custom. */
export function randomPrompt(lang, current = "", deck = null) {
  const all = promptSuggestions(lang, deck);
  const options = all.filter((p) => p !== current);
  const pool = options.length ? options : all;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function promptForDeck(deck, lang) {
  if (isPremadeDeck(deck)) {
    if (deck?.prompt) return deck.prompt;
    return randomPrompt(lang, "", deck);
  }
  // Custom decks: start from a generic prompt that fits any cards.
  return randomPrompt(lang, "", null);
}

const DECK_LIBRARY_KEY = "sympathie.decks";

function validCard(card) {
  if (!card || typeof card.id !== "string") return false;
  if (card.type === "emoji") {
    const emoji = typeof card.emoji === "string" ? card.emoji : "";
    const label = typeof card.label === "string" ? card.label : "";
    return Boolean(emoji || label);
  }
  if (card.type === "image") return typeof card.src === "string" && card.src.length > 0;
  return false;
}

// The host's deck library is kept on this device so a new room can reuse
// uploaded photos without picking them again. Image files themselves stay on
// the server under /uploads.
export function loadDeckLibrary() {
  try {
    const raw = localStorage.getItem(DECK_LIBRARY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.decks)) return null;
    const decks = data.decks
      .filter((deck) => deck && typeof deck.id === "string" && typeof deck.name === "string" && deck.id !== PEOPLE_DECK_ID)
      .map((deck) => ({
        id: deck.id,
        ...(typeof deck.presetId === "string" && deck.presetId ? { presetId: deck.presetId.slice(0, 40) } : {}),
        name: String(deck.name).slice(0, 40),
        icon: typeof deck.icon === "string" ? deck.icon.slice(0, 8) : "",
        prompt: typeof deck.prompt === "string" ? deck.prompt.slice(0, 160) : "",
        cards: (Array.isArray(deck.cards) ? deck.cards : []).filter(validCard).slice(0, deck.presetId === "countries" ? MAX_DECK_CARDS : DECK_CARD_MAX),
      }))
      .filter((deck) => deck.cards.length > 0 || deck.name);
    if (!decks.length) return null;
    const activeDeckId = decks.some((deck) => deck.id === data.activeDeckId)
      ? data.activeDeckId
      : decks[0].id;
    return { decks, activeDeckId };
  } catch {
    return null;
  }
}

export function saveDeckLibrary(decks, activeDeckId) {
  try {
    localStorage.setItem(
      DECK_LIBRARY_KEY,
      JSON.stringify({ decks: withoutPeopleDeck(decks), activeDeckId: activeDeckId === PEOPLE_DECK_ID ? withoutPeopleDeck(decks)[0]?.id || "" : activeDeckId })
    );
  } catch {
    /* storage full or blocked */
  }
}
