/** Package paths, data root and small filesystem helpers for the Host half. */
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** `host/host.mjs` stays one level below the package root after the build. */
export const PACKAGE_ROOT = resolve(here, '..');
export const PYTHON_SCRIPT = join(PACKAGE_ROOT, 'python', 'figure_stats.py');
export const ROUTE_PREFIX = '/dsh-figure-workbench';

export function dataRoot(): string {
  const home = process.env.DSH_HOME ?? process.cwd();
  return join(home, 'figure-workbench');
}

export function tmpDir(): string {
  return join(dataRoot(), 'tmp');
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}
