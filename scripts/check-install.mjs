import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = resolve(process.argv[2], 'node_modules', '@gqy20/dsh-figure-workbench');
const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
assert.equal(manifest.name, '@gqy20/dsh-figure-workbench');
const patch = await readFile(join(dir, manifest.dsh.bundle.patch), 'utf8');
assert.ok(patch.includes('name: ' + JSON.stringify(manifest.name)));
const host = await import(pathToFileURL(join(dir, manifest.exports['.'])));
assert.equal(typeof host.apply, 'function');
for (const name of ["host/portable/portable.mjs","host/portable/nodeWorkerEntry.js","host/portable/component/monty.component.core.wasm","projects/lesson9/project.json", "examples/lesson9.csv", "src/shared/figure.ts", "shared/figure.mjs", "python/figure_stats.py", "python/plot_version.py.lock", "python/research.py", "python/research.py.lock", "python/isolation.py", "python/project_env.py", "python/worker.py", "skills/scientific-plotting/SKILL.md"]) await access(join(dir, name));
let loaded;
globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
await import(pathToFileURL(join(dir, manifest.exports['./client'])));
assert.equal(loaded.id, manifest.name);
assert.equal(typeof loaded.factory, 'function');
