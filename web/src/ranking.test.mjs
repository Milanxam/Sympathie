import { seatedBonds, seatedRanking, tableHighlights, tableStories } from "./ranking.js";

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const players = [
  { id: "a", name: "Ada", score: 8 },
  { id: "b", name: "Bea", score: 6 },
];

const bonds = [
  { knower: "a", knowerName: "Ada", known: "b", knownName: "Bea", matches: 4, spots: 5, rounds: 1 },
  { knower: "b", knowerName: "Bea", known: "a", knownName: "Ada", matches: 1, spots: 5, rounds: 1 },
  { knower: "c", knowerName: "Cam", known: "a", knownName: "Ada", matches: 5, spots: 5, rounds: 1 },
];

assert(seatedRanking(players)[0].name === "Ada", "highest score ranks first");
assert(seatedBonds(bonds, players).length === 2, "leaver bonds drop out");

const classic = tableHighlights({ mode: "classic", players, bonds, myId: "a" });
assert(classic.highlights.some((item) => item.id === "knows-me" && item.vars.a === "Bea"), "who knows me best ignores the leaver");
assert(classic.highlights.some((item) => item.id === "asymmetry"), "couple asymmetry is shown");
assert(classic.couples[0].aRate === 0.8 && classic.couples[0].bRate === 0.2, "Ada knows Bea 80% and Bea knows Ada 20%");

const stories = tableStories(bonds, [], { mode: "classic", players });
assert(!stories.some((story) => JSON.stringify(story.vars).includes("Cam")), "stories omit the player who left");

const comparePlayers = [
  { id: "a", name: "Ada", score: 10 },
  { id: "b", name: "Bea", score: 10 },
  { id: "d", name: "Dee", score: 4 },
];
const compareBonds = [
  { knower: "a", knowerName: "Ada", known: "b", knownName: "Bea", matches: 4, spots: 5, rounds: 1 },
  { knower: "b", knowerName: "Bea", known: "a", knownName: "Ada", matches: 4, spots: 5, rounds: 1 },
  { knower: "a", knowerName: "Ada", known: "d", knownName: "Dee", matches: 1, spots: 5, rounds: 1 },
  { knower: "d", knowerName: "Dee", known: "a", knownName: "Ada", matches: 1, spots: 5, rounds: 1 },
  { knower: "b", knowerName: "Bea", known: "d", knownName: "Dee", matches: 2, spots: 5, rounds: 1 },
  { knower: "d", knowerName: "Dee", known: "b", knownName: "Bea", matches: 2, spots: 5, rounds: 1 },
];
const compare = tableHighlights({ mode: "personal", players: comparePlayers, bonds: compareBonds, myId: "a" });
assert(compare.mine[0].name === "Bea" && compare.mine[0].rate === 0.8, "compare taste with me");
assert(compare.pairs.some((pair) => pair.rate === 0.8) && compare.pairs.some((pair) => pair.rate === 0.2), "compare pair taste factors");

console.log("ranking tests passed");
