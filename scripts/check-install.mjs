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
for (const name of [
  'AGENTS.md',
  'CHANGELOG.md',
  'docs/DETAIL.md',
  'docs/grouped-statistics.md',
  'examples/lesson9.csv',
  'examples/units.csv',
  'examples/units-next.csv',
  'scripts/replay.mjs',
  'projects/lesson9/project.json',
  'shared/figure.mjs',
  'python/figure_stats.py',
  'python/research.py',
  'python/research.py.lock',
  'python/isolation.py',
  'python/project_env.py',
  'python/worker.py',
  'skills/scientific-plotting/SKILL.md',
])
  await access(join(dir, name));
for (const doc of ['DESIGN.md', 'ROADMAP.md'])
  await assert.rejects(access(join(dir, 'docs', doc)), { code: 'ENOENT' });
let loaded;
globalThis.window = {
  __ModuleLoader__: {
    load(entry) {
      loaded = entry;
    },
  },
};
await import(pathToFileURL(join(dir, manifest.exports['./client'])));
assert.equal(loaded.id, manifest.name);
assert.equal(typeof loaded.factory, 'function');
