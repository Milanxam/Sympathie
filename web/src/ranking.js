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

export function pct(rate) {
  return Math.round((Number(rate) || 0) * 100);
}

export function seatedIds(players) {
  return new Set((players || []).filter(Boolean).map((p) => p.id));
}

// Bonds keep names after someone leaves. Results only use people still seated.
export function seatedBonds(bonds, players) {
  const ids = seatedIds(players);
  return (bonds || []).filter((b) => b && ids.has(b.knower) && ids.has(b.known) && b.spots > 0 && b.rounds > 0);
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

function uniquePairs(bonds) {
  const seen = new Set();
  const rows = [];
  for (const bond of bonds) {
    const key = pairKey(bond.knower, bond.known);
    if (seen.has(key)) continue;
    seen.add(key);
    const a = bond.knower < bond.known ? bond.knower : bond.known;
    const b = bond.knower < bond.known ? bond.known : bond.knower;
    rows.push({
      a,
      b,
      aName: a === bond.knower ? bond.knowerName : bond.knownName,
      bName: b === bond.knower ? bond.knowerName : bond.knownName,
      matches: bond.matches,
      spots: bond.spots,
      rate: bond.matches / bond.spots,
    });
  }
  return rows;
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
      // Pool both directions. An average of the two rates would drift when
      // one person guessed the other more often.
      rate: (forward.matches + back.matches) / (forward.spots + back.spots),
      aRate: aGuessedB.matches / aGuessedB.spots,
      bRate: bGuessedA.matches / bGuessedA.spots,
      gap: Math.abs(aGuessedB.matches / aGuessedB.spots - bGuessedA.matches / bGuessedA.spots),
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

function namedPlayers(players) {
  return [...(players || [])]
    .filter(Boolean)
    .sort((a, b) => displayName(a).localeCompare(displayName(b)) || String(a.id).localeCompare(String(b.id)));
}

export function relationshipCells(bonds, players, { compare = false } = {}) {
  const list = seatedBonds(bonds, players);
  const people = namedPlayers(players);
  const byDir = new Map();
  for (const bond of list) {
    byDir.set(`${bond.knower}\0${bond.known}`, { ...bond, rate: bond.matches / bond.spots });
  }
  const cells = [];
  for (const from of people) {
    for (const to of people) {
      if (from.id === to.id) {
        cells.push({ from: from.id, to: to.id, fromName: displayName(from), toName: displayName(to), rate: null, self: true });
        continue;
      }
      const bond = byDir.get(`${from.id}\0${to.id}`);
      const reverse = byDir.get(`${to.id}\0${from.id}`);
      const use = bond || (compare ? reverse : null);
      cells.push({
        from: from.id,
        to: to.id,
        fromName: displayName(from),
        toName: displayName(to),
        rate: use ? use.matches / use.spots : null,
        matches: use?.matches || 0,
        spots: use?.spots || 0,
        self: false,
      });
    }
  }
  return { people, cells };
}

export function tableHighlights({ mode, players, bonds, myId }) {
  const compare = mode === "personal";
  const list = seatedBonds(bonds, players);
  const people = namedPlayers(players);
  const names = Object.fromEntries(people.map((p) => [p.id, displayName(p)]));
  const highlights = [];

  if (compare) {
    const pairs = uniquePairs(list).sort((a, b) => b.rate - a.rate || a.aName.localeCompare(b.aName));
    const mine = pairs
      .filter((pair) => pair.a === myId || pair.b === myId)
      .map((pair) => ({
        id: pair.a === myId ? pair.b : pair.a,
        name: pair.a === myId ? pair.bName : pair.aName,
        rate: pair.rate,
        matches: pair.matches,
        spots: pair.spots,
      }))
      .sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name));
    if (mine[0]) {
      highlights.push({
        id: "taste-me",
        kicker: "over.tasteMeKicker",
        title: "over.tasteMeTitle",
        body: "over.tasteMeBody",
        vars: { a: mine[0].name, pct: pct(mine[0].rate), n: mine[0].matches, total: mine[0].spots },
      });
    }
    if (pairs[0]) {
      highlights.push({
        id: "taste-pair",
        kicker: "over.tastePairKicker",
        title: "over.tastePairTitle",
        body: "over.tastePairBody",
        vars: {
          a: pairs[0].aName,
          b: pairs[0].bName,
          pct: pct(pairs[0].rate),
          n: pairs[0].matches,
          total: pairs[0].spots,
        },
      });
    }
    const alike = personTotals(
      list.map((bond) => ({ ...bond })),
      "knower"
    );
    let closest = null;
    for (const row of alike) {
      if (betterRate(row, closest)) closest = row;
    }
    const furthest = alike.reduce((worst, row) => (!worst || row.rate < worst.rate ? row : worst), null);
    if (closest && alike.length > 1 && furthest && closest.rate > furthest.rate) {
      highlights.push({
        id: "taste-table",
        kicker: "over.tasteTableKicker",
        title: "over.tasteTableTitle",
        body: "over.tasteTableBody",
        vars: { a: closest.name, pct: pct(closest.rate), n: closest.matches, total: closest.spots },
      });
    }
    return {
      compare: true,
      highlights,
      mine,
      pairs,
      couples: pairs,
      chart: relationshipCells(list, players, { compare: true }),
    };
  }

  const aboutMe = list
    .filter((bond) => bond.known === myId)
    .map((bond) => ({ ...bond, rate: bond.matches / bond.spots }))
    .sort((a, b) => b.rate - a.rate || b.matches - a.matches);
  if (aboutMe[0]) {
    highlights.push({
      id: "knows-me",
      kicker: "over.knowsMeKicker",
      title: "over.knowsMeTitle",
      body: "over.knowsMeBody",
      vars: {
        a: aboutMe[0].knowerName,
        pct: pct(aboutMe[0].rate),
        n: aboutMe[0].matches,
        total: aboutMe[0].spots,
      },
    });
  }

  let knowsWho = null;
  for (const bond of list) {
    const row = { ...bond, rate: bond.matches / bond.spots };
    if (betterRate(row, knowsWho)) knowsWho = row;
  }
  if (knowsWho) {
    highlights.push({
      id: "knows-who",
      kicker: "over.knowsWhoKicker",
      title: "over.knowsWhoTitle",
      body: "over.knowsWhoBody",
      vars: {
        a: knowsWho.knowerName,
        b: knowsWho.knownName,
        pct: pct(knowsWho.rate),
        n: knowsWho.matches,
        total: knowsWho.spots,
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
    highlights.push({
      id: "sync",
      kicker: "over.syncPairKicker",
      title: "over.syncPairTitle",
      body: "over.syncPairBody",
      vars: { a: together.aName, b: together.bName, pct: pct(together.rate), n: together.matches, total: together.spots },
    });
  }

  const readers = personTotals(list, "knower");
  let reader = null;
  for (const row of readers) {
    if (betterRate(row, reader)) reader = row;
  }
  const weakestReader = readers.reduce((worst, row) => (!worst || row.rate < worst.rate ? row : worst), null);
  if (reader && readers.length > 1 && weakestReader && reader.rate > weakestReader.rate) {
    highlights.push({
      id: "guesser",
      kicker: "over.bestGuesserKicker",
      title: "over.bestGuesserTitle",
      body: "over.bestGuesserBody",
      vars: { a: reader.name, pct: pct(reader.rate), n: reader.matches, total: reader.spots },
    });
  }

  const couples = [...mutual].sort((a, b) => b.gap - a.gap || b.rate - a.rate);
  if (couples[0] && couples[0].gap > 0) {
    const pair = couples[0];
    highlights.push({
      id: "asymmetry",
      kicker: "over.asymKicker",
      title: "over.asymTitle",
      body: "over.asymBody",
      vars: {
        a: pair.aName,
        b: pair.bName,
        ap: pct(pair.aRate),
        bp: pct(pair.bRate),
      },
    });
  }

  const radarAxes = people.filter((p) => p.id !== myId).map((p) => {
    const guessedMe = list.find((bond) => bond.knower === p.id && bond.known === myId);
    const iGuessed = list.find((bond) => bond.knower === myId && bond.known === p.id);
    return {
      id: p.id,
      name: names[p.id],
      knowsMe: guessedMe ? guessedMe.matches / guessedMe.spots : 0,
      iKnow: iGuessed ? iGuessed.matches / iGuessed.spots : 0,
      hasKnowsMe: Boolean(guessedMe),
      hasIKnow: Boolean(iGuessed),
    };
  });

  return {
    compare: false,
    highlights,
    aboutMe,
    couples: mutual,
    radarAxes,
    chart: relationshipCells(list, players, { compare: false }),
  };
}

function classicStories(list, deckBonds) {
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

function compareStories(list, deckBonds) {
  const stories = [];
  const pairs = uniquePairs(list);
  const { most, least } = bestAndWorst(pairs);
  if (most) {
    stories.push({
      id: "alike",
      kicker: "over.alikeKicker",
      title: "over.alikeTitle",
      body: "over.alikeBody",
      vars: {
        a: most.aName,
        b: most.bName,
        n: most.matches,
        total: most.spots,
        pct: pct(most.rate),
      },
    });
  }

  const deckList = (deckBonds || []).filter((b) => b && b.spots > 0 && b.rounds > 0 && b.deckName);
  const byDeck = new Map();
  for (const bond of deckList) {
    const key = bond.deckId || bond.deckName;
    if (!byDeck.has(key)) byDeck.set(key, []);
    byDeck.get(key).push(bond);
  }
  let deckBest = null;
  for (const group of byDeck.values()) {
    for (const row of uniquePairs(group)) {
      if (betterRate({ ...row, deckName: group[0].deckName }, deckBest)) {
        deckBest = { ...row, deckName: group[0].deckName };
      }
    }
  }
  if (deckBest && pairs.length > 0) {
    stories.push({
      id: "deck-alike",
      kicker: "over.alikeDeckKicker",
      title: "over.alikeDeckTitle",
      body: "over.alikeDeckBody",
      vars: {
        a: deckBest.aName,
        b: deckBest.bName,
        n: deckBest.matches,
        total: deckBest.spots,
        pct: pct(deckBest.rate),
        deck: deckBest.deckName,
      },
    });
  }

  const alike = personTotals(list, "knower");
  let closest = null;
  for (const row of alike) {
    if (betterRate(row, closest)) closest = row;
  }
  const furthest = alike.reduce((worst, row) => (!worst || row.rate < worst.rate ? row : worst), null);
  if (closest && alike.length > 1 && furthest && closest.rate > furthest.rate) {
    stories.push({
      id: "table-alike",
      kicker: "over.alikeTableKicker",
      title: "over.alikeTableTitle",
      body: "over.alikeTableBody",
      vars: { a: closest.name, n: closest.matches, total: closest.spots, pct: pct(closest.rate) },
    });
  }

  if (least && most && least.rate < most.rate) {
    stories.push({
      id: "unlike",
      kicker: "over.unlikeKicker",
      title: "over.unlikeTitle",
      body: "over.unlikeBody",
      vars: {
        a: least.aName,
        b: least.bName,
        n: least.matches,
        total: least.spots,
        pct: pct(least.rate),
      },
    });
  }

  return stories;
}

// tableStories turns accumulated bonds into the end-of-game stories.
// Every comparison uses the people still seated. Rates use matched spots over
// compared spots, so a longer game does not automatically win.
export function tableStories(bonds, deckBonds, opts = {}) {
  const players = opts.players;
  const list = players ? seatedBonds(bonds, players) : (bonds || []).filter((b) => b && b.spots > 0 && b.rounds > 0);
  const decks = players ? seatedBonds(deckBonds, players) : deckBonds;
  if (opts.mode === "personal") return compareStories(list, decks);
  return classicStories(list, decks);
}
