// White Elephant (a.k.a. Yankee Swap) rules engine.
//
// Every player brings one gift, so a gift's id is the id of the player who brought it.
//
// Rules implemented:
//   1. Turn order is drawn at random before the game starts.
//   2. On your turn you either OPEN a wrapped gift (not your own, unless it's the only
//      one left) or STEAL a gift someone has already opened.
//   3. If your gift is stolen, you go immediately: open a wrapped gift or steal a
//      different one. You can't steal back the gift that was just taken from you.
//   4. A gift is locked after it has been stolen `stealLimit` times (default 3) and
//      stays with whoever holds it. A stealLimit of 0 means "no limit".
//   5. A turn ends when someone opens a wrapped gift; then the next player in order goes.
//   6. Final swap (optional, default on): after the last player's turn, player #1 — who
//      never had a chance to steal — may swap their gift with any unlocked gift, or keep it.
//
// The game is stored as a config + list of actions; the state is always rebuilt by
// replaying the actions. That makes "undo" trivial (drop the last action) and keeps
// every player's screen consistent.
//
// Pure module: no DOM, no storage.

export const DEFAULT_SETTINGS = Object.freeze({ stealLimit: 3, finalSwap: true });

export class RuleError extends Error {}

/** Build a game config. `order` is the turn order (player ids), already shuffled. */
export function createConfig(order, settings = {}) {
  if (!Array.isArray(order) || order.length < 2) throw new RuleError('At least 2 players with gifts are needed.');
  if (new Set(order).size !== order.length) throw new RuleError('A player appears twice in the turn order.');
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return {
    order: [...order],
    stealLimit: Math.max(0, Math.floor(Number(s.stealLimit) || 0)),
    finalSwap: !!s.finalSwap,
  };
}

export function shuffled(ids, random = Math.random) {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function initialState(config) {
  return {
    config,
    phase: 'playing', // 'playing' | 'finalSwap' | 'done'
    turn: 0, // index into config.order of whose numbered turn it is
    active: config.order[0], // who must act right now
    blocked: null, // gift the active player may not steal (it was just taken from them)
    holderOf: {}, // giftId -> playerId
    giftOf: {}, // playerId -> giftId
    steals: {}, // giftId -> times stolen
    opened: [], // giftIds in the order they were opened
    log: [], // human-readable history entries
  };
}

/** Rebuild state from config + actions. Throws RuleError if any action is illegal. */
export function replay(config, actions = []) {
  let state = initialState(config);
  for (const a of actions) state = applyAction(state, a);
  return state;
}

export function isLocked(state, giftId) {
  const limit = state.config.stealLimit;
  return limit > 0 && (state.steals[giftId] || 0) >= limit;
}

export function unopenedGifts(state) {
  const opened = new Set(state.opened);
  return state.config.order.filter((g) => !opened.has(g));
}

/** What the active player may do right now. */
export function legalMoves(state) {
  const none = { open: [], steal: [], swap: [], keep: false };
  if (state.phase === 'done') return none;
  const me = state.active;

  if (state.phase === 'finalSwap') {
    const mine = state.giftOf[me];
    if (isLocked(state, mine)) return { ...none, keep: true };
    const swap = state.opened.filter((g) => g !== mine && !isLocked(state, g));
    return { ...none, swap, keep: true };
  }

  const wrapped = unopenedGifts(state);
  const notMine = wrapped.filter((g) => g !== me);
  const open = notMine.length ? notMine : wrapped;
  const steal = state.opened.filter(
    (g) => state.holderOf[g] !== me && !isLocked(state, g) && g !== state.blocked,
  );
  return { ...none, open, steal };
}

/**
 * Apply one action and return the new state (the input is not modified).
 * Actions: {type:'open', by, gift} | {type:'steal', by, gift} | {type:'swap', by, gift} | {type:'keep', by}
 */
export function applyAction(prev, action) {
  const s = structuredCloneState(prev);
  if (!action || typeof action !== 'object') throw new RuleError('Missing action.');
  if (s.phase === 'done') throw new RuleError('The game is over.');
  if (action.by !== s.active) throw new RuleError("It isn't that player's turn.");
  const moves = legalMoves(s);
  const { gift, by } = action;

  switch (action.type) {
    case 'open': {
      if (s.phase !== 'playing') throw new RuleError('No gifts can be opened now.');
      if (!moves.open.includes(gift)) {
        throw new RuleError(gift === by ? "You can't open your own gift while others are still wrapped." : "That gift can't be opened.");
      }
      s.opened.push(gift);
      s.holderOf[gift] = by;
      s.giftOf[by] = gift;
      s.steals[gift] = 0;
      s.log.push({ type: 'open', by, gift });
      advanceTurn(s);
      return s;
    }
    case 'steal': {
      if (s.phase !== 'playing') throw new RuleError('No steals now.');
      if (!moves.steal.includes(gift)) {
        if (gift === s.blocked) throw new RuleError("You can't steal back the gift that was just taken from you.");
        if (isLocked(s, gift)) throw new RuleError('That gift is locked.');
        throw new RuleError("That gift can't be stolen.");
      }
      const victim = s.holderOf[gift];
      s.holderOf[gift] = by;
      s.giftOf[by] = gift;
      delete s.giftOf[victim];
      s.steals[gift] = (s.steals[gift] || 0) + 1;
      s.log.push({ type: 'steal', by, gift, from: victim, locked: isLocked(s, gift) });
      s.active = victim;
      s.blocked = gift;
      return s;
    }
    case 'swap': {
      if (s.phase !== 'finalSwap') throw new RuleError('Swapping is only allowed in the final round.');
      if (!moves.swap.includes(gift)) throw new RuleError("That gift can't be swapped.");
      const mine = s.giftOf[by];
      const other = s.holderOf[gift];
      s.holderOf[gift] = by;
      s.giftOf[by] = gift;
      s.holderOf[mine] = other;
      s.giftOf[other] = mine;
      s.log.push({ type: 'swap', by, gift, from: other, gave: mine });
      finish(s);
      return s;
    }
    case 'keep': {
      if (s.phase !== 'finalSwap') throw new RuleError('Nothing to keep yet.');
      s.log.push({ type: 'keep', by, gift: s.giftOf[by] });
      finish(s);
      return s;
    }
    default:
      throw new RuleError(`Unknown action "${action.type}".`);
  }
}

function advanceTurn(s) {
  s.turn += 1;
  s.blocked = null;
  const { order } = s.config;
  if (s.turn < order.length) {
    s.active = order[s.turn];
    return;
  }
  const first = order[0];
  s.phase = 'finalSwap';
  s.active = first;
  const moves = legalMoves(s);
  if (!s.config.finalSwap || moves.swap.length === 0) finish(s);
}

function finish(s) {
  s.phase = 'done';
  s.active = null;
  s.blocked = null;
}

/** Final results: one row per gift with who brought it and who won it. */
export function results(state) {
  return state.config.order.map((gift) => ({
    gift,
    from: gift,
    winner: state.holderOf[gift] ?? null,
    steals: state.steals[gift] || 0,
    locked: isLocked(state, gift),
  }));
}

function structuredCloneState(s) {
  return {
    config: s.config, // never mutated
    phase: s.phase,
    turn: s.turn,
    active: s.active,
    blocked: s.blocked,
    holderOf: { ...s.holderOf },
    giftOf: { ...s.giftOf },
    steals: { ...s.steals },
    opened: [...s.opened],
    log: [...s.log],
  };
}
