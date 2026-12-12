// Builds the three artifacts used by installation and tests:
//
//   host/host.mjs       Host business logic (ESM, Node built-ins external)
//   shared/figure.mjs   Shared geometry/validation for the Node test suite
//   client.js           Browser bundle wrapped in the Client loader factory
//
// `react` stays external in the Client bundle, so no duplicate React ships.
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { wrapBundle } from './wrap.mjs';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));

// A clean checkout has no generated directories yet.
await mkdir(resolve(root, 'host'), { recursive: true });
await mkdir(resolve(root, 'shared'), { recursive: true });

async function bundle(options) {
  const result = await build({
    absWorkingDir: root,
    bundle: true,
    write: false,
    legalComments: 'none',
    charset: 'utf8',
    sourcemap: false,
    logLevel: 'warning',
    ...options,
  });
  return result.outputFiles[0].text;
}

// Host half: plain ESM for the Loader, no third-party runtime dependencies.
const host = await bundle({
  entryPoints: [resolve(root, 'src/host/index.ts')],
  outfile: resolve(root, 'host/host.mjs'),
  format: 'esm',
  platform: 'node',
  target: ['node20'],
});
await writeFile(resolve(root, 'host/host.mjs'), host, 'utf8');

// Self-contained Node replay bundle. Keep WASM assets next to Monty's worker.
const portable = resolve(root, 'host/portable');
const monty = resolve(root, 'node_modules/@pydantic/monty');
await mkdir(resolve(portable, 'component'), { recursive: true });
const { COMPONENT_MODULE_NAMES } =
  await import('../node_modules/@pydantic/monty/dist/worker/componentModules.js');
for (const file of COMPONENT_MODULE_NAMES)
  await copyFile(resolve(monty, 'dist/worker/component', file), resolve(portable, 'component', file));
await copyFile(
  resolve(root, 'node_modules/@bytecodealliance/preview2-shim/dist/io/worker-thread.bundle.js'),
  resolve(portable, 'worker-thread.bundle.js'),
);
await copyFile(
  resolve(root, 'node_modules/@bytecodealliance/preview2-shim/LICENSE'),
  resolve(portable, 'LICENSE-preview2-shim'),
);
await copyFile(resolve(monty, 'LICENSE'), resolve(portable, 'LICENSE-monty'));
await copyFile(resolve(root, 'node_modules/csv-parse/LICENSE'), resolve(portable, 'LICENSE-csv-parse'));
await writeFile(resolve(portable, 'package.json'), JSON.stringify({ type: 'module', private: true }));
for (const [entry, output] of [
  ['src/portable/run.ts', 'portable.mjs'],
  [resolve(monty, 'dist/worker/nodeWorkerEntry.js'), 'nodeWorkerEntry.js'],
]) {
  await build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    banner: {
      js: "import { createRequire as createNodeRequire } from 'node:module';const require=createNodeRequire(import.meta.url);",
    },
    target: ['node22'],
    legalComments: 'inline',
    outfile: resolve(portable, output),
  });
}

// Shared module for Node-side tests; the browser and Host bundle their own copy.
const shared = await bundle({
  entryPoints: [resolve(root, 'src/shared/figure.ts')],
  outfile: resolve(root, 'shared/figure.mjs'),
  format: 'esm',
  platform: 'neutral',
  target: ['es2022'],
});
await writeFile(resolve(root, 'shared/figure.mjs'), shared, 'utf8');

const receipt = await bundle({
  entryPoints: [resolve(root, 'src/shared/receipt.ts')],
  outfile: resolve(root, 'shared/receipt.mjs'),
  format: 'esm',
  platform: 'neutral',
  target: ['es2022'],
});
await writeFile(resolve(root, 'shared/receipt.mjs'), receipt, 'utf8');

// Client half: CommonJS inside the loader factory.
const client = await bundle({
  entryPoints: [resolve(root, 'src/client/index.tsx')],
  outfile: resolve(root, 'client.js'),
  format: 'cjs',
  platform: 'browser',
  target: ['chrome120'],
  external: ['react'],
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
});
const output = wrapBundle(client, pkg);
await writeFile(resolve(root, 'client.js'), output, 'utf8');

const kib = (text) => (Buffer.byteLength(text, 'utf8') / 1024).toFixed(1);
console.log(`built ${pkg.name}@${pkg.version}`);
console.log(`  host/host.mjs      ${kib(host)} KiB`);
console.log(`  shared/figure.mjs  ${kib(shared)} KiB`);
console.log(`  shared/receipt.mjs ${kib(receipt)} KiB`);
console.log(`  client.js          ${kib(output)} KiB`);
