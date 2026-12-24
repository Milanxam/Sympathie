import { createDeckDealer } from "./decks.js";

function deckOf(n, id = "test") {
  return {
    id,
    cards: Array.from({ length: n }, (_, i) => ({
      id: `c${i}`,
      type: "emoji",
      emoji: "🃏",
      label: `Card ${i}`,
    })),
  };
}

function ids(cards) {
  return cards.map((card) => card.id);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const fifty = createDeckDealer(deckOf(50));
const sets = [];
let previous = [];
for (let i = 0; i < 10; i += 1) {
  const hand = fifty.deal(previous);
  assert(hand.length === 5, `hand ${i} should have 5 cards`);
  sets.push(ids(hand));
  previous = ids(hand);
}
const flat = sets.flat();
assert(flat.length === 50, "10 hands should deal 50 cards");
assert(new Set(flat).size === 50, "a 50-card deck must give 10 unique sets of 5");

const eleventh = ids(fifty.deal(previous));
assert(eleventh.length === 5, "after the deck runs out a new hand is still dealt");
assert(eleventh.some((id) => flat.includes(id)), "after the deck runs out images may repeat");

const animals = createDeckDealer(deckOf(92, "animals"));
const seen = new Set();
let last = [];
for (let i = 0; i < 4; i += 1) {
  const hand = ids(animals.deal(last));
  for (const id of hand) {
    assert(!seen.has(id), `reroll ${i} repeated ${id} before the deck ran out`);
    seen.add(id);
  }
  last = hand;
}

const dealer = createDeckDealer(deckOf(50));
let hand = dealer.deal();
const before = ids(hand);
hand = dealer.replace(hand, 0);
assert(hand.length === 5, "card reroll keeps five cards");
assert(hand[0].id !== before[0], "card reroll deals a new image");
assert(!before.includes(hand[0].id), "card reroll uses an unused image");
assert(dealer.canReplace(hand), "a large deck can still replace a card");

const tiny = createDeckDealer(deckOf(5));
const only = tiny.deal();
assert(!tiny.canReplace(only), "a five-card deck has no spare image to reroll onto");

console.log("deck dealer checks passed");
