// Run against Wrangler's actual dry-run bundle, never a hand-written mock.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const file = process.argv[2];
assert.ok(file, "Pass the actual bundled Worker entrypoint");
assert.equal(globalThis.AdigunCADEngine, undefined);
const started = performance.now();
const worker = await import(pathToFileURL(resolve(file)).href);
assert.equal(typeof worker.default?.fetch, "function");
assert.equal(
  globalThis.AdigunCADEngine,
  undefined,
  "Bundler must keep full catalogue initialization out of cold startup",
);
console.log(
  "PASS actual bundle keeps native catalogue lazy; import ms=" +
    Math.round(performance.now() - started),
);
