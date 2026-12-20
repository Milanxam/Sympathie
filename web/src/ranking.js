// Ranking lists only people who are still connected. A player who left, or
// whose seat is waiting out a results grace, drops off the board at once.

export function seatedRanking(players) {
  return [...(players || [])]
    .filter((p) => p && p.connected !== false)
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

// tableStories turns accumulated bonds into the three end-of-game stories.
// Rates use matched spots over all compared spots, so a longer game does not
// automatically beat a perfect short one.
export function tableStories(bonds) {
  const list = (bonds || []).filter((b) => b && b.spots > 0 && b.rounds > 0);
  let knows = null;
  for (const bond of list) {
    const rate = bond.matches / bond.spots;
    if (
      !knows ||
      rate > knows.rate ||
      (rate === knows.rate && bond.matches > knows.matches)
    ) {
      knows = { ...bond, rate };
    }
  }

  const pairs = new Map();
  for (const bond of list) {
    const key = pairKey(bond.knower, bond.known);
    const prev = pairs.get(key) || {
      a: bond.knower < bond.known ? bond.knower : bond.known,
      b: bond.knower < bond.known ? bond.known : bond.knower,
      aName: bond.knower < bond.known ? bond.knowerName : bond.knownName,
      bName: bond.knower < bond.known ? bond.knownName : bond.knowerName,
      matches: 0,
      spots: 0,
    };
    prev.matches += bond.matches;
    prev.spots += bond.spots;
    if (bond.knower === prev.a) prev.aName = bond.knowerName || prev.aName;
    if (bond.known === prev.a) prev.aName = bond.knownName || prev.aName;
    if (bond.knower === prev.b) prev.bName = bond.knowerName || prev.bName;
    if (bond.known === prev.b) prev.bName = bond.knownName || prev.bName;
    pairs.set(key, prev);
  }

  let most = null;
  let least = null;
  for (const pair of pairs.values()) {
    const rate = pair.matches / pair.spots;
    const row = { ...pair, rate };
    if (!most || rate > most.rate || (rate === most.rate && pair.matches > most.matches)) {
      most = row;
    }
    if (!least || rate < least.rate || (rate === least.rate && pair.matches < least.matches)) {
      least = row;
    }
  }
  if (most && least && most.a === least.a && most.b === least.b) {
    least = null;
  }

  return { knows, most, least };
}
