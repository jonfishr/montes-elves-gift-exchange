import { test, assert, assertEqual, assertThrows, seeded } from './harness.js';
import {
  createConfig, replay, applyAction, legalMoves, results, isLocked, initialState, shuffled,
} from '../js/logic/whiteElephant.js';

const open = (by, gift) => ({ type: 'open', by, gift });
const steal = (by, gift) => ({ type: 'steal', by, gift });

test('elephant: needs at least 2 players', () => {
  assertThrows(() => createConfig(['a']), /At least 2/);
  assertThrows(() => createConfig(['a', 'a']), /twice/);
});

test('elephant: simple game with no steals', () => {
  const cfg = createConfig(['a', 'b', 'c'], { finalSwap: false });
  const s = replay(cfg, [open('a', 'b'), open('b', 'c'), open('c', 'a')]);
  assertEqual(s.phase, 'done');
  assertEqual(s.holderOf, { b: 'a', c: 'b', a: 'c' });
});

test('elephant: only the active player may act', () => {
  const cfg = createConfig(['a', 'b', 'c']);
  assertThrows(() => replay(cfg, [open('b', 'a')]), /turn/);
});

test("elephant: can't open your own gift while others are wrapped", () => {
  const cfg = createConfig(['a', 'b', 'c']);
  assertThrows(() => replay(cfg, [open('a', 'a')]), /own gift/);
});

test('elephant: last player may open their own gift if it is the only one left', () => {
  const cfg = createConfig(['a', 'b', 'c'], { finalSwap: false });
  const s = replay(cfg, [open('a', 'b'), open('b', 'a'), open('c', 'c')]);
  assertEqual(s.phase, 'done');
  assertEqual(s.holderOf.c, 'c');
});

test('elephant: steal passes the turn to the victim, who cannot steal it back', () => {
  const cfg = createConfig(['a', 'b', 'c', 'd']);
  let s = replay(cfg, [open('a', 'b'), steal('b', 'b')]);
  assertEqual(s.active, 'a');
  assertEqual(s.blocked, 'b');
  assertEqual(s.holderOf.b, 'b');
  assertEqual(s.giftOf.a, undefined);
  assertThrows(() => applyAction(s, steal('a', 'b')), /steal back/);
  s = applyAction(s, open('a', 'c'));
  // Turn passes to the next numbered player after the one who started the chain.
  assertEqual(s.active, 'c');
  assertEqual(s.blocked, null);
});

test('elephant: gift locks after the steal limit', () => {
  const cfg = createConfig(['a', 'b', 'c', 'd', 'e'], { stealLimit: 2 });
  let s = replay(cfg, [
    open('a', 'b'), // a has b
    steal('b', 'b'), // b steals b (1)
    open('a', 'c'), // a opens c; turn → c
    steal('c', 'b'), // c steals b (2) → locked
  ]);
  assert(isLocked(s, 'b'), 'gift b should be locked');
  assertEqual(s.active, 'b');
  assert(!legalMoves(s).steal.includes('b'), 'locked gift must not be stealable');
  assertThrows(() => applyAction(s, steal('b', 'b')), /locked|steal back/);
});

test('elephant: stealLimit 0 means unlimited steals', () => {
  const cfg = createConfig(['a', 'b', 'c'], { stealLimit: 0 });
  let s = replay(cfg, [open('a', 'b'), steal('b', 'b'), open('a', 'c'), steal('c', 'b')]);
  assertEqual(s.steals.b, 2);
  assert(!isLocked(s, 'b'));
});

test('elephant: final swap lets player 1 trade with an unlocked gift', () => {
  const cfg = createConfig(['a', 'b', 'c'], { finalSwap: true });
  let s = replay(cfg, [open('a', 'b'), open('b', 'c'), open('c', 'a')]);
  assertEqual(s.phase, 'finalSwap');
  assertEqual(s.active, 'a');
  s = applyAction(s, { type: 'swap', by: 'a', gift: 'c' });
  assertEqual(s.phase, 'done');
  assertEqual(s.holderOf.c, 'a');
  assertEqual(s.holderOf.b, 'b');
});

test('elephant: player 1 may keep their gift in the final round', () => {
  const cfg = createConfig(['a', 'b', 'c']);
  let s = replay(cfg, [open('a', 'b'), open('b', 'c'), open('c', 'a'), { type: 'keep', by: 'a' }]);
  assertEqual(s.phase, 'done');
  assertEqual(s.holderOf.b, 'a');
});

test('elephant: final swap is skipped when player 1 holds a locked gift', () => {
  const cfg = createConfig(['a', 'b', 'c'], { stealLimit: 1 });
  // a opens b; b steals b (locked) ; a opens c; c opens a; a holds c (not locked) → swap phase
  let s = replay(cfg, [open('a', 'b'), steal('b', 'b'), open('a', 'c'), open('c', 'a')]);
  assertEqual(s.phase, 'finalSwap');
  assert(!legalMoves(s).swap.includes('b'), 'locked gift b not swappable');
  // A game where player 1 ends up holding a locked gift: no final swap, game ends.
  const cfg2 = createConfig(['a', 'b', 'c', 'd'], { stealLimit: 1 });
  const s2 = replay(cfg2, [
    open('a', 'b'), // a has b
    open('b', 'c'), // b has c; turn → c
    steal('c', 'b'), // c takes b from a (locked)
    steal('a', 'c'), // a takes c from b (locked)
    open('b', 'd'), // b opens d; turn → d
    open('d', 'a'), // d opens a; last turn
  ]);
  assertEqual(s2.giftOf.a, 'c');
  assert(isLocked(s2, 'c'));
  assertEqual(s2.phase, 'done');
});

test('elephant: final swap disabled ends the game after the last turn', () => {
  const cfg = createConfig(['a', 'b'], { finalSwap: false });
  const s = replay(cfg, [open('a', 'b'), open('b', 'a')]);
  assertEqual(s.phase, 'done');
});

test('elephant: input state is never mutated', () => {
  const cfg = createConfig(['a', 'b', 'c']);
  const s0 = initialState(cfg);
  const before = JSON.stringify(s0);
  applyAction(s0, open('a', 'b'));
  assertEqual(JSON.stringify(s0), before);
});

test('elephant: random 50-player games always end with one gift per player', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = seeded(seed);
    const players = Array.from({ length: 50 }, (_, i) => `p${i}`);
    const cfg = createConfig(shuffled(players, rnd), { stealLimit: 3, finalSwap: true });
    let s = replay(cfg, []);
    let guard = 0;
    while (s.phase !== 'done') {
      if (++guard > 5000) throw new Error('game did not finish');
      const m = legalMoves(s);
      const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
      let action;
      if (s.phase === 'finalSwap') {
        action = m.swap.length && rnd() < 0.5 ? { type: 'swap', by: s.active, gift: pick(m.swap) } : { type: 'keep', by: s.active };
      } else if (m.steal.length && rnd() < 0.45) {
        action = steal(s.active, pick(m.steal));
      } else {
        action = open(s.active, pick(m.open));
      }
      s = applyAction(s, action);
      // Invariant: nobody holds two gifts, every held gift's holder agrees.
      for (const [g, p] of Object.entries(s.holderOf)) assertEqual(s.giftOf[p], g, `seed ${seed} consistency`);
      for (const g of Object.keys(s.steals)) {
        assert(s.steals[g] <= 3, `seed ${seed}: gift ${g} stolen ${s.steals[g]} times`);
      }
    }
    const r = results(s);
    assertEqual(r.length, 50);
    const winners = new Set(r.map((x) => x.winner));
    assertEqual(winners.size, 50, `seed ${seed}: every player wins exactly one gift`);
    assert(!winners.has(null), `seed ${seed}: unclaimed gift`);
  }
});

test('elephant: replay is deterministic (undo = drop last action)', () => {
  const cfg = createConfig(['a', 'b', 'c', 'd']);
  const actions = [open('a', 'b'), steal('b', 'b'), open('a', 'c')];
  const full = replay(cfg, actions);
  const undone = replay(cfg, actions.slice(0, -1));
  assertEqual(undone.active, 'a');
  assertEqual(full.active, 'c');
});
