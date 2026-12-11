import { test, assert, assertEqual, assertThrows, seeded } from './harness.js';
import { drawSecretSanta, validateDraw, countLoops } from '../js/logic/draw.js';

const people = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

test('draw: 2 people swap with each other', () => {
  const d = drawSecretSanta(['a', 'b'], [], seeded(1));
  assertEqual(d, { a: 'b', b: 'a' });
});

test('draw: fewer than 2 people is an error', () => {
  assertThrows(() => drawSecretSanta(['a']), /At least 2/);
});

for (const n of [3, 5, 10, 50, 100, 200]) {
  test(`draw: ${n} people form one valid loop (50 seeds)`, () => {
    const ids = people(n);
    for (let seed = 1; seed <= 50; seed++) {
      const d = drawSecretSanta(ids, [], seeded(seed));
      assertEqual(validateDraw(ids, d), [], `seed ${seed}`);
      assertEqual(countLoops(d), 1, `seed ${seed} loops`);
    }
  });
}

test('draw: exclusions are respected in both directions (50 people, 20 pairs)', () => {
  const ids = people(50);
  const exclusions = [];
  for (let i = 0; i < 40; i += 2) exclusions.push([ids[i], ids[i + 1]]);
  for (let seed = 1; seed <= 50; seed++) {
    const d = drawSecretSanta(ids, exclusions, seeded(seed));
    assertEqual(validateDraw(ids, d, exclusions), [], `seed ${seed}`);
  }
});

test('draw: heavy exclusions still find a draw when one exists', () => {
  // 6 people in 3 "households"; nobody may draw within their household.
  const ids = people(6);
  const exclusions = [['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6']];
  for (let seed = 1; seed <= 30; seed++) {
    const d = drawSecretSanta(ids, exclusions, seeded(seed));
    assertEqual(validateDraw(ids, d, exclusions), [], `seed ${seed}`);
  }
});

test('draw: impossible exclusions give a clear error', () => {
  const ids = ['a', 'b', 'c'];
  assertThrows(() => drawSecretSanta(ids, [['a', 'b'], ['a', 'c']]), /excluded from everybody/);
});

test('draw: exclusions naming unknown people are ignored', () => {
  const d = drawSecretSanta(['a', 'b', 'c'], [['a', 'zzz']], seeded(3));
  assertEqual(validateDraw(['a', 'b', 'c'], d), []);
});

test('draw: is random (different seeds give different draws)', () => {
  const ids = people(20);
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) seen.add(JSON.stringify(drawSecretSanta(ids, [], seeded(seed))));
  assert(seen.size > 15, `only ${seen.size} distinct draws`);
});

test('validateDraw catches self-draws and double recipients', () => {
  const problems = validateDraw(['a', 'b', 'c'], { a: 'a', b: 'c', c: 'c' });
  assert(problems.some((p) => p.includes('drew themselves')));
  assert(problems.some((p) => p.includes('receives 2')));
});
