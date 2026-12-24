// Ranking lists everyone still seated, including a player whose phone is away.
// A player who taps Leave is removed from the room and drops off the board.

export function seatedRanking(players) {
  return [...(players || [])]
    .filter((p) => p)
    .sort(
      (a, b) =>
        (b.score || 0) - (a.score || 0) ||
        displayName(a).localeCompare(displayName(b))
    );
}

export function displayName(player) {
  const name = String(player?.name || "").trim();
  return name || "?";
}

function pairKey(a, b) {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

function betterRate(candidate, current) {
  if (!current) return true;
  if (candidate.rate !== current.rate) return candidate.rate > current.rate;
  return candidate.matches > current.matches;
}

function worseRate(candidate, current) {
  if (!current) return true;
  if (candidate.rate !== current.rate) return candidate.rate < current.rate;
  return candidate.matches < current.matches;
}

function pairRows(bonds) {
  const pairs = new Map();
  for (const bond of bonds) {
    const key = pairKey(bond.knower, bond.known);
    const prev = pairs.get(key) || {
      a: bond.knower < bond.known ? bond.knower : bond.known,
      b: bond.knower < bond.known ? bond.known : bond.knower,
      aName: bond.knower < bond.known ? bond.knowerName : bond.knownName,
      bName: bond.knower < bond.known ? bond.knownName : bond.knowerName,
      matches: 0,
      spots: 0,
      deckName: bond.deckName || "",
    };
    prev.matches += bond.matches;
    prev.spots += bond.spots;
    if (bond.knower === prev.a) prev.aName = bond.knowerName || prev.aName;
    if (bond.known === prev.a) prev.aName = bond.knownName || prev.aName;
    if (bond.knower === prev.b) prev.bName = bond.knowerName || prev.bName;
    if (bond.known === prev.b) prev.bName = bond.knownName || prev.bName;
    if (bond.deckName) prev.deckName = bond.deckName;
    pairs.set(key, prev);
  }
  return [...pairs.values()].map((pair) => ({ ...pair, rate: pair.matches / pair.spots }));
}

function bestAndWorst(rows) {
  let most = null;
  let least = null;
  for (const row of rows) {
    if (betterRate(row, most)) most = row;
    if (worseRate(row, least)) least = row;
  }
  if (most && least && most.a === least.a && most.b === least.b && (most.deckName || "") === (least.deckName || "")) {
    least = null;
  }
  return { most, least };
}

function personTotals(bonds, side) {
  const totals = new Map();
  for (const bond of bonds) {
    const id = side === "knower" ? bond.knower : bond.known;
    const name = side === "knower" ? bond.knowerName : bond.knownName;
    const prev = totals.get(id) || { id, name, matches: 0, spots: 0 };
    prev.matches += bond.matches;
    prev.spots += bond.spots;
    if (name) prev.name = name;
    totals.set(id, prev);
  }
  return [...totals.values()]
    .filter((row) => row.spots > 0)
    .map((row) => ({ ...row, rate: row.matches / row.spots }));
}

function mutualPairs(bonds) {
  const byDirection = new Map();
  for (const bond of bonds) {
    byDirection.set(`${bond.knower}\0${bond.known}`, bond);
  }
  const seen = new Set();
  const rows = [];
  for (const bond of bonds) {
    const key = pairKey(bond.knower, bond.known);
    if (seen.has(key)) continue;
    const forward = byDirection.get(`${bond.knower}\0${bond.known}`);
    const back = byDirection.get(`${bond.known}\0${bond.knower}`);
    if (!forward || !back || forward.spots <= 0 || back.spots <= 0) continue;
    seen.add(key);
    const a = bond.knower < bond.known ? bond.knower : bond.known;
    const b = bond.knower < bond.known ? bond.known : bond.knower;
    const aName = a === forward.knower ? forward.knowerName : forward.knownName;
    const bName = b === forward.knower ? forward.knowerName : forward.knownName;
    const aGuessedB = forward.knower === a ? forward : back;
    const bGuessedA = forward.knower === b ? forward : back;
    const perfect = forward.matches === forward.spots && back.matches === back.spots;
    rows.push({
      a,
      b,
      aName,
      bName,
      matches: forward.matches + back.matches,
      spots: forward.spots + back.spots,
      rate: (forward.matches / forward.spots + back.matches / back.spots) / 2,
      perfect,
      forward,
      back,
      aGuessedB,
      bGuessedA,
    });
  }
  return rows;
}

function peopleIn(bonds) {
  const ids = new Set();
  for (const bond of bonds) {
    ids.add(bond.knower);
    ids.add(bond.known);
  }
  return ids.size;
}

// tableStories turns accumulated bonds into the end-of-game stories.
// Every comparison uses the whole table, not only the host. Rates use matched
// spots over compared spots, so a longer game does not automatically win.
// With only two people, skip stories that restate the same two guesses.
export function tableStories(bonds, deckBonds) {
  const list = (bonds || []).filter((b) => b && b.spots > 0 && b.rounds > 0);
  const stories = [];
  const twoPlayerTable = peopleIn(list) <= 2;
  const onlyOneGuess = list.length === 1;

  let knows = null;
  for (const bond of list) {
    const row = { ...bond, rate: bond.matches / bond.spots };
    if (betterRate(row, knows)) knows = row;
  }
  if (knows) {
    const perfect = knows.matches === knows.spots;
    stories.push({
      id: "knows",
      kicker: onlyOneGuess ? "over.knowsOnlyKicker" : "over.knowsKicker",
      title: perfect
        ? onlyOneGuess
          ? "over.knowsOnlyPerfectTitle"
          : "over.knowsPerfectTitle"
        : onlyOneGuess
          ? "over.knowsOnlyTitle"
          : "over.knowsTitle",
      body: perfect ? "over.knowsPerfectBody" : "over.knowsBody",
      vars: {
        a: knows.knowerName,
        b: knows.knownName,
        n: knows.matches,
        total: knows.spots,
      },
    });
  }

  const mutual = mutualPairs(list);
  let together = null;
  for (const row of mutual) {
    if (!together) {
      together = row;
      continue;
    }
    if (row.perfect !== together.perfect) {
      if (row.perfect) together = row;
      continue;
    }
    if (betterRate(row, together)) together = row;
  }
  if (together) {
    stories.push({
      id: "mutual",
      kicker: "over.mutualKicker",
      title: "over.mutualTitle",
      body: together.perfect ? "over.mutualPerfectBody" : "over.mutualBody",
      vars: {
        a: together.aName,
        b: together.bName,
        n: together.matches,
        total: together.spots,
        ab: together.aGuessedB.matches,
        abt: together.aGuessedB.spots,
        ba: together.bGuessedA.matches,
        bat: together.bGuessedA.spots,
      },
    });
  }

  const pairs = pairRows(list);
  const { most, least } = bestAndWorst(pairs);
  if (most && pairs.length > 1) {
    stories.push({
      id: "sync",
      kicker: "over.syncKicker",
      title: "over.syncTitle",
      body: "over.syncBody",
      vars: { a: most.aName, b: most.bName, n: most.matches, total: most.spots },
    });
  }

  const deckList = (deckBonds || []).filter((b) => b && b.spots > 0 && b.rounds > 0 && b.deckName);
  const deckPairs = [];
  const byDeck = new Map();
  for (const bond of deckList) {
    const key = bond.deckId || bond.deckName;
    if (!byDeck.has(key)) byDeck.set(key, []);
    byDeck.get(key).push(bond);
  }
  for (const group of byDeck.values()) {
    deckPairs.push(...pairRows(group));
  }
  let deckBest = null;
  for (const row of deckPairs) {
    if (betterRate(row, deckBest)) deckBest = row;
  }
  if (deckBest && deckPairs.length > 1) {
    stories.push({
      id: "deck",
      kicker: "over.deckKicker",
      title: "over.deckTitle",
      body: "over.deckBody",
      vars: {
        a: deckBest.aName,
        b: deckBest.bName,
        n: deckBest.matches,
        total: deckBest.spots,
        deck: deckBest.deckName,
      },
    });
  }

  const readers = personTotals(list, "knower");
  let reader = null;
  for (const row of readers) {
    if (betterRate(row, reader)) reader = row;
  }
  const weakestReader = readers.reduce((worst, row) => (!worst || row.rate < worst.rate ? row : worst), null);
  if (!twoPlayerTable && reader && readers.length > 1 && weakestReader && reader.rate > weakestReader.rate) {
    stories.push({
      id: "reader",
      kicker: "over.readerKicker",
      title: "over.readerTitle",
      body: "over.readerBody",
      vars: { a: reader.name, n: reader.matches, total: reader.spots },
    });
  }

  const known = personTotals(list, "known");
  let mystery = null;
  for (const row of known) {
    if (worseRate(row, mystery)) mystery = row;
  }
  const easiest = known.reduce((best, row) => (!best || row.rate > best.rate ? row : best), null);
  if (!twoPlayerTable && mystery && known.length > 1 && easiest && mystery.rate < easiest.rate) {
    stories.push({
      id: "mystery",
      kicker: "over.mysteryKicker",
      title: "over.mysteryTitle",
      body: "over.mysteryBody",
      vars: { a: mystery.name, n: mystery.matches, total: mystery.spots },
    });
  }

  if (least && most && least.rate < most.rate) {
    stories.push({
      id: "drift",
      kicker: "over.driftKicker",
      title: "over.driftTitle",
      body: "over.driftBody",
      vars: { a: least.aName, b: least.bName, n: least.matches, total: least.spots },
    });
  }

  return stories;
}
