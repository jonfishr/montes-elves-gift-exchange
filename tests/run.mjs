// Run the logic tests in Node:  node tests/run.mjs
// (Or open tests/index.html in a browser served from the project folder.)
import { run } from './harness.js';
import './draw.test.js';
import './whiteElephant.test.js';

const { failed } = await run();
process.exit(failed ? 1 : 0);
