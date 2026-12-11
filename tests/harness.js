// Tiny test harness that runs both in a browser (tests/index.html) and in Node
// (`node tests/run.mjs`), so the project needs no dependencies.

const tests = [];

export function test(name, fn) {
  tests.push({ name, fn });
}

export function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg);
}

export function assertEqual(actual, expected, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg ? msg + ': ' : ''}expected ${e}, got ${a}`);
}

export function assertThrows(fn, pattern, msg = '') {
  try {
    fn();
  } catch (err) {
    if (pattern && !pattern.test(err.message)) {
      throw new Error(`${msg ? msg + ': ' : ''}threw "${err.message}", expected ${pattern}`);
    }
    return err;
  }
  throw new Error(`${msg ? msg + ': ' : ''}expected an error`);
}

/** Deterministic RNG (mulberry32) so failures can be reproduced. */
export function seeded(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export async function run(report = console.log) {
  let passed = 0;
  const failures = [];
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      report(`ok   ${t.name}`);
    } catch (err) {
      failures.push({ name: t.name, error: err });
      report(`FAIL ${t.name}\n     ${err.message}`);
    }
  }
  report(`\n${passed} passed, ${failures.length} failed`);
  return { passed, failed: failures.length, failures };
}
