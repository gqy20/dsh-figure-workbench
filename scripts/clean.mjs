import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
for (const target of ['client.js', 'host/host.mjs', 'shared/figure.mjs']) {
  await rm(resolve(root, target), { force: true });
}
await rm(resolve(root,'host/portable'),{recursive:true,force:true});
console.log('removed generated artifacts');
