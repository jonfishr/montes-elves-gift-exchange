// Secret Santa draw.
//
// Rules:
//   - Everyone gives exactly one gift and receives exactly one gift.
//   - Nobody draws themselves.
//   - Excluded pairs (e.g. spouses, manager/report) never draw each other, in either direction.
//   - Preferred: everyone forms one big loop (A→B→C→…→A), so there are no little
//     "A gives to B, B gives to A" swaps. If exclusions make a single loop impossible,
//     we fall back to any valid draw that still avoids two-person swaps (when possible).
//
// Pure module: no DOM, no storage. `random` is injectable for tests.

/**
 * @param {string[]} ids          participant ids
 * @param {Array<[string,string]>} exclusions  pairs that must not draw each other
 * @param {() => number} [random] RNG returning [0,1)
 * @returns {Record<string,string>} giverId -> recipientId
 */
export function drawSecretSanta(ids, exclusions = [], random = Math.random) {
  const people = [...new Set(ids)];
  if (people.length < 2) throw new DrawError('At least 2 people are needed for a draw.');

  const blocked = new Map(people.map((p) => [p, new Set([p])]));
  for (const [a, b] of exclusions) {
    if (blocked.has(a) && blocked.has(b)) {
      blocked.get(a).add(b);
      blocked.get(b).add(a);
    }
  }
  const allowed = (giver, recipient) => !blocked.get(giver).has(recipient);

  // Quick impossibility check: someone excluded from everyone.
  for (const p of people) {
    if (people.every((q) => !allowed(p, q))) {
      throw new DrawError('Someone is excluded from everybody else, so no draw is possible. Remove an exclusion.');
    }
  }

  const cycle = findSingleLoop(people, allowed, random);
  if (cycle) return cycle;

  const fallback = findAnyDraw(people, allowed, random, people.length > 2);
  if (fallback) return fallback;

  throw new DrawError('The exclusions are too strict to make a fair draw. Remove one or two and try again.');
}

export class DrawError extends Error {}

/** Check a draw against all rules. Returns a list of problems (empty = valid). */
export function validateDraw(ids, assignments, exclusions = []) {
  const problems = [];
  const people = new Set(ids);
  const received = new Map();
  for (const p of people) {
    const r = assignments[p];
    if (!r) { problems.push(`${p} has no recipient`); continue; }
    if (r === p) problems.push(`${p} drew themselves`);
    if (!people.has(r)) problems.push(`${p} drew unknown ${r}`);
    received.set(r, (received.get(r) || 0) + 1);
  }
  for (const p of people) {
    if (received.get(p) !== 1) problems.push(`${p} receives ${received.get(p) || 0} gifts`);
  }
  for (const [a, b] of exclusions) {
    if (assignments[a] === b || assignments[b] === a) problems.push(`${a} and ${b} are excluded but paired`);
  }
  return problems;
}

/** Number of separate loops in a draw (1 = one big loop). */
export function countLoops(assignments) {
  const seen = new Set();
  let loops = 0;
  for (const start of Object.keys(assignments)) {
    if (seen.has(start)) continue;
    loops++;
    let cur = start;
    while (!seen.has(cur)) { seen.add(cur); cur = assignments[cur]; }
  }
  return loops;
}

function shuffle(arr, random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Randomized depth-first search for one loop through everybody, with a step budget
// per attempt so heavily-constrained cases can't hang the browser.
function findSingleLoop(people, allowed, random) {
  const n = people.length;
  const ATTEMPTS = 30;
  const STEP_BUDGET = 20000;

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const order = shuffle(people, random);
    const start = order[0];
    const path = [start];
    const used = new Set([start]);
    let steps = 0;

    const dfs = () => {
      if (++steps > STEP_BUDGET) return false;
      if (path.length === n) return allowed(path[n - 1], start);
      const last = path[path.length - 1];
      const candidates = shuffle(order.filter((p) => !used.has(p) && allowed(last, p)), random);
      for (const next of candidates) {
        path.push(next);
        used.add(next);
        if (dfs()) return true;
        path.pop();
        used.delete(next);
        if (steps > STEP_BUDGET) return false;
      }
      return false;
    };

    if (dfs()) {
      const result = {};
      for (let i = 0; i < n; i++) result[path[i]] = path[(i + 1) % n];
      return result;
    }
  }
  return null;
}

// Random restarts of a greedy matching; avoids 2-person swaps when asked.
function findAnyDraw(people, allowed, random, avoidSwaps) {
  for (let attempt = 0; attempt < 5000; attempt++) {
    const givers = shuffle(people, random);
    const remaining = new Set(people);
    const result = {};
    let ok = true;
    for (const g of givers) {
      const options = shuffle([...remaining], random).filter(
        (r) => allowed(g, r) && !(avoidSwaps && result[r] === g),
      );
      if (!options.length) { ok = false; break; }
      result[g] = options[0];
      remaining.delete(options[0]);
    }
    if (ok) return result;
  }
  return null;
}
