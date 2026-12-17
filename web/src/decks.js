import { translate } from "./i18n.js";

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

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function drawCards(deck, n = 5) {
  return shuffle(deck?.cards || []).slice(0, n).map(withEmoji);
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
  "superpowers",
  "vacation",
]);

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
    id: "weekend",
    icon: "🏖️",
    name: ["Weekend", "Wochenende"],
    cards: [
      ["wk-beach", "🏖️", "Beach", "Strand"],
      ["wk-game", "🎮", "Games", "Spiele"],
      ["wk-hike", "🥾", "Hike", "Wanderung"],
      ["wk-party", "🎉", "Party", "Party"],
      ["wk-sleep", "😴", "Sleeping in", "Ausschlafen"],
      ["wk-movie", "🎬", "Movie", "Film"],
      ["wk-brunch", "🥂", "Brunch", "Brunch"],
      ["wk-drive", "🚗", "Road trip", "Roadtrip"],
      ["wk-music", "🎵", "Concert", "Konzert"],
      ["wk-picnic", "🧺", "Picnic", "Picknick"],
      ["wk-home", "🏠", "Stay home", "Zuhause bleiben"],
      ["wk-sport", "⚽", "Sport", "Sport"],
      ["wk-book", "📚", "Reading", "Lesen"],
      ["wk-shop", "🛍️", "Shopping", "Shoppen"],
      ["wk-friends", "👯", "Friends", "Freunde"],
    ],
  },
  {
    id: "breakfast",
    icon: "🥐",
    name: ["Breakfast", "Frühstück"],
    cards: [
      ["bf-pancakes", "🥞", "Pancakes", "Pfannkuchen"],
      ["bf-eggs", "🍳", "Eggs", "Eier"],
      ["bf-cereal", "🥣", "Cereal", "Müsli"],
      ["bf-bacon", "🥓", "Bacon", "Speck"],
      ["bf-fruit", "🍓", "Fruit", "Obst"],
      ["bf-toast", "🍞", "Toast", "Toast"],
      ["bf-yogurt", "🥛", "Yogurt", "Joghurt"],
      ["bf-coffee", "☕", "Coffee", "Kaffee"],
      ["bf-croissant", "🥐", "Croissant", "Croissant"],
      ["bf-oatmeal", "🥣", "Oatmeal", "Haferbrei"],
      ["bf-smoothie", "🥤", "Smoothie", "Smoothie"],
      ["bf-waffle", "🧇", "Waffles", "Waffeln"],
    ],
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
    id: "places",
    icon: "🗺️",
    name: ["Places", "Orte"],
    cards: [
      ["vac-paris", "🗼", "Paris", "Paris"],
      ["vac-tokyo", "🏯", "Tokyo", "Tokio"],
      ["vac-safari", "🦁", "Safari", "Safari"],
      ["vac-ski", "🎿", "Mountains", "Berge"],
      ["vac-cruise", "🚢", "Sea", "Meer"],
      ["vac-beach", "🏝️", "Island", "Insel"],
      ["vac-city", "🏙️", "City", "Stadt"],
      ["vac-desert", "🏜️", "Desert", "Wüste"],
      ["vac-country", "🌾", "Countryside", "Land"],
      ["vac-forest", "🌲", "Forest", "Wald"],
      ["vac-snow", "❄️", "Snow", "Schnee"],
      ["vac-home", "🏡", "Home", "Zuhause"],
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
    ],
  },
];

// Keyword → emoji, English and German. First match wins, so specific words
// come before general ones.
const EMOJI_HINTS = [
  [["win", "won", "winner", "champion", "gewinn", "sieg", "pokal", "trophy"], "🏆"],
  [["birthday", "geburtstag", "cake", "kuchen", "torte"], "🎂"],
  [["gift", "present", "geschenk"], "🎁"],
  [["party", "celebrat", "feier", "fest"], "🎉"],
  [["money", "cash", "rich", "geld", "reich", "salary", "gehalt", "lohn"], "💰"],
  [["pizza"], "🍕"],
  [["burger"], "🍔"],
  [["coffee", "kaffee"], "☕"],
  [["cook", "kochen", "bake", "backen", "kitchen", "küche"], "🍳"],
  [["eat", "dinner", "lunch", "essen", "food", "hungry", "hunger"], "🍽️"],
  [["drink", "beer", "bier", "wine", "wein", "cocktail"], "🍹"],
  [["ice cream", "eis"], "🍦"],
  [["chocolate", "schoko"], "🍫"],
  [["late", "spät", "clock", "uhr", "deadline"], "⏰"],
  [["rain", "regen", "storm", "sturm"], "🌧️"],
  [["snow", "schnee", "winter", "cold", "kalt"], "❄️"],
  [["sun", "sonne", "summer", "sommer", "hot", "heiß", "heiss"], "☀️"],
  [["beach", "strand", "sea", "meer", "ocean"], "🏖️"],
  [["holiday", "vacation", "urlaub", "ferien", "trip", "reise", "travel"], "✈️"],
  [["train", "zug", "bahn"], "🚆"],
  [["car", "auto", "drive", "fahren", "traffic", "stau"], "🚗"],
  [["bike", "fahrrad", "cycle"], "🚲"],
  [["lost", "verlauf", "verirr", "map", "karte"], "🧭"],
  [["phone", "handy", "smartphone", "battery", "akku"], "📱"],
  [["power", "strom", "electric"], "🔌"],
  [["lock", "schloss", "schlüssel", "key", "ausgesperrt"], "🔑"],
  [["cancel", "absag", "ausfall", "fallen aus"], "❌"],
  [["argu", "fight", "streit", "angry", "wut", "ärger"], "💢"],
  [["silence", "stille", "awkward", "peinlich", "embarrass"], "😬"],
  [["laugh", "lachen", "funny", "lustig", "joke", "witz"], "😂"],
  [["cry", "weinen", "sad", "traurig", "tears", "träne"], "😢"],
  [["love", "liebe", "date", "kiss", "kuss", "romantic"], "❤️"],
  [["friend", "freund", "together", "zusammen", "hug", "umarm"], "🤗"],
  [["help", "hilf", "support", "unterstütz"], "🤝"],
  [["visit", "besuch", "guest", "gast", "door", "tür"], "🚪"],
  [["news", "nachricht", "neuigkeit", "newspaper", "zeitung"], "📰"],
  [["surprise", "überrasch"], "🎊"],
  [["sleep", "schlaf", "nap", "bed", "bett", "tired", "müde"], "😴"],
  [["free day", "freier tag", "day off", "relax", "entspann", "chill"], "🌴"],
  [["work", "arbeit", "job", "office", "büro", "boss", "chef"], "💼"],
  [["school", "schule", "exam", "prüfung", "test", "study", "lernen", "homework"], "📚"],
  [["book", "buch", "read", "lesen"], "📖"],
  [["movie", "film", "cinema", "kino"], "🎬"],
  [["music", "musik", "song", "concert", "konzert", "sing"], "🎵"],
  [["game", "spiel", "gaming", "play", "zocken"], "🎮"],
  [["sport", "gym", "fitness", "run", "laufen", "football", "fußball", "soccer"], "⚽"],
  [["hike", "wander", "mountain", "berg", "walk", "spazier"], "🥾"],
  [["shop", "einkauf", "kaufen", "buy"], "🛍️"],
  [["clean", "putzen", "aufräum", "chore", "haushalt", "wash", "wasch"], "🧹"],
  [["spill", "verschütt", "kleckern", "mess"], "🫗"],
  [["plan", "pläne", "goal", "ziel", "idea", "idee"], "✅"],
  [["health", "gesund", "doctor", "arzt", "sick", "krank"], "🩺"],
  [["dog", "hund"], "🐶"],
  [["cat", "katze"], "🐱"],
  [["baby", "kind", "child"], "👶"],
  [["flower", "blume", "garden", "garten"], "🌷"],
  [["star", "stern", "wish", "wunsch", "dream", "traum"], "⭐"],
  [["fear", "angst", "scary", "gruselig", "spider", "spinne"], "😱"],
  [["luck", "glück", "lucky"], "🍀"],
  [["secret", "geheimnis"], "🤫"],
  [["time", "zeit", "wait", "warten"], "⏳"],
];

const EMOJI_FALLBACKS = ["✨", "🌟", "💫", "🎈", "🧩", "🎯", "🪄", "🌈"];

/** Picks a fitting emoji for a card's text, with a stable fallback for unknown words. */
export function suggestEmoji(label) {
  const text = String(label || "").toLowerCase();
  for (const [keys, emoji] of EMOJI_HINTS) {
    if (keys.some((key) => text.includes(key))) return emoji;
  }
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return EMOJI_FALLBACKS[Math.abs(hash) % EMOJI_FALLBACKS.length];
}

/** Makes sure every emoji card has an emoji; photo cards are left alone. */
export function withEmoji(card) {
  if (!card || card.type === "image" || card.emoji) return card;
  return { ...card, emoji: suggestEmoji(card.label) };
}

export function scenarioDeckPresets(lang) {
  const german = lang === "de";
  return SCENARIOS.map((deck) => ({
    id: deck.id,
    icon: deck.icon,
    name: german ? deck.name[1] : deck.name[0],
    prompt: pickLang(DECK_PROMPTS[deck.id]?.[0] || GENERIC_PROMPTS[0], german),
    cards: deck.cards.map(([id, emoji, en, de]) => ({
      id,
      type: "emoji",
      emoji,
      label: german ? de : en,
    })),
  }));
}

function pickLang(pair, german) {
  return german ? pair[1] : pair[0];
}

/** Built-in animals + scenario packs (not host-made photo/emoji decks). */
export function isPremadeDeck(deck) {
  if (!deck) return false;
  if (deck.id === "animals" || DECK_PROMPTS[deck.id]) return true;
  const names = new Set(SCENARIOS.flatMap((s) => s.name));
  return names.has(deck.name);
}

function premadeKey(deck) {
  if (!deck) return null;
  if (deck.id === "animals" || DECK_PROMPTS[deck.id]) return deck.id;
  const match = SCENARIOS.find((s) => s.name.includes(deck.name));
  return match?.id || null;
}

/** The icon shown next to a deck: its own, a scenario deck's by name, or a fallback by content. */
export function deckIcon(deck) {
  if (!deck) return "🃏";
  if (deck.icon) return deck.icon;
  for (const scenario of SCENARIOS) {
    if (scenario.name.includes(deck.name)) return scenario.icon;
  }
  if (deck.id === "animals") return "🐾";
  if ((deck.cards || []).some((c) => c.type === "image")) return "🖼️";
  return "🃏";
}

export function emojiDeckPresets(lang) {
  const german = lang === "de";
  return [
    {
      id: "animals",
      icon: "🐾",
      name: translate(lang, "deck.animals.name"),
      prompt: translate(lang, "deck.animals.prompt"),
      cards: ANIMALS.map(([id, emoji, en, de]) => ({
        id,
        type: "emoji",
        emoji,
        label: german ? de : en,
      })),
    },
  ];
}

// Drops the old built-in decks and keeps one full animals deck, plus anything
// the host made themselves (photos, Pinterest).
export function withAnimalsOnly(decks, lang) {
  const animals = builtinLibrary(lang)[0];
  const custom = (decks || []).filter(
    (deck) => deck && deck.id !== "animals" && !LEGACY_DECK_IDS.has(deck.id)
  );
  return [animals, ...custom];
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
  weekend: [
    ["Rank these from the perfect weekend to the worst", "Sortiere vom perfekten zum schlimmsten Wochenende"],
    ["Rank by what you would actually do this Saturday", "Sortiere danach, was du diesen Samstag wirklich machen würdest"],
    ["Rank from most to least relaxing", "Sortiere von am entspannendsten bis am anstrengendsten"],
    ["Rank by what the group should plan next", "Sortiere danach, was die Gruppe als Nächstes planen sollte"],
    ["Rank from cozy to adventurous", "Sortiere von gemütlich bis abenteuerlich"],
  ],
  breakfast: [
    ["Rank these breakfasts from best to worst", "Sortiere diese Frühstücke von am besten bis am schlechtesten"],
    ["Rank by what you would eat every morning", "Sortiere danach, was du jeden Morgen essen würdest"],
    ["Rank from most to least filling", "Sortiere von am sättigendsten bis am leichtesten"],
    ["Rank by what you would serve guests", "Sortiere danach, was du Gästen servieren würdest"],
    ["Rank from weekday rush to lazy Sunday", "Sortiere vom Wochentags-Stress bis zum gemütlichen Sonntag"],
  ],
  powers: [
    ["Rank these superpowers from most wanted to least", "Sortiere diese Superkräfte von am begehrtesten bis am wenigsten"],
    ["Rank by which power you would trust yourself with", "Sortiere danach, welcher Kraft du dir selbst am meisten vertrauen würdest"],
    ["Rank from most useful day-to-day to least", "Sortiere von am nützlichsten im Alltag bis am nutzlosesten"],
    ["Rank by which power would cause the most chaos", "Sortiere danach, welche Kraft das meiste Chaos anrichten würde"],
    ["Rank from most to least likely to get you into trouble", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten, dich in Schwierigkeiten zu bringen"],
  ],
  places: [
    ["Rank these trips from dream to nightmare", "Sortiere diese Reiseziele vom Traum zum Albtraum"],
    ["Rank by where you would go next with the group", "Sortiere danach, wohin du als Nächstes mit der Gruppe gehen würdest"],
    ["Rank from most to least relaxing vacation", "Sortiere vom entspanntesten bis zum anstrengendsten Urlaub"],
    ["Rank by where you would live for a year", "Sortiere danach, wo du ein Jahr lang leben würdest"],
    ["Rank from bucket-list to been-there-done-that", "Sortiere von der Bucket List bis zu schon-mal-da-gewesen"],
  ],
  "good-situations": [
    ["Rank from happiest to least exciting", "Sortiere von am glücklichsten bis am wenigsten aufregend"],
    ["Rank by what you want to happen most", "Sortiere danach, was du am meisten erleben möchtest"],
    ["Rank from most memorable to most ordinary", "Sortiere von am einprägsamsten bis am alltäglichsten"],
    ["Rank by what would make the best story later", "Sortiere danach, was später die beste Geschichte abgeben würde"],
    ["Rank from most to least likely this year", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten dieses Jahr"],
  ],
  "bad-situations": [
    ["Rank from worst to least bad", "Sortiere von am schlimmsten bis am erträglichsten"],
    ["Rank by how stressful it would feel", "Sortiere danach, wie stressig es sich anfühlen würde"],
    ["Rank from most to least likely to happen to you", "Sortiere von am wahrscheinlichsten bis am unwahrscheinlichsten, dass es dir passiert"],
    ["Rank by how well you would handle it", "Sortiere danach, wie gut du damit klarkommen würdest"],
    ["Rank from most embarrassing to most annoying", "Sortiere von am peinlichsten bis am nervigsten"],
  ],
};

function localizePairs(pairs, lang) {
  const index = lang === "de" ? 1 : 0;
  return pairs.map((entry) => entry[index]);
}

export function promptSuggestions(lang, deck) {
  const key = premadeKey(deck);
  if (key && DECK_PROMPTS[key]) return localizePairs(DECK_PROMPTS[key], lang);
  if (isPremadeDeck(deck) && deck?.prompt) {
    // Premade with a stored prompt but no pool: still prefer generics + that prompt.
    return [deck.prompt, ...localizePairs(GENERIC_PROMPTS, lang)];
  }
  return localizePairs(GENERIC_PROMPTS, lang);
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
  if (card.type === "emoji") return typeof card.emoji === "string";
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
      .filter((deck) => deck && typeof deck.id === "string" && typeof deck.name === "string")
      .map((deck) => ({
        id: deck.id,
        name: String(deck.name).slice(0, 40),
        icon: typeof deck.icon === "string" ? deck.icon.slice(0, 8) : "",
        prompt: typeof deck.prompt === "string" ? deck.prompt.slice(0, 160) : "",
        cards: (Array.isArray(deck.cards) ? deck.cards : []).filter(validCard).slice(0, 40),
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
      JSON.stringify({ decks, activeDeckId })
    );
  } catch {
    /* storage full or blocked */
  }
}
