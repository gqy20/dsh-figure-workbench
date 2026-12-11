/** Package paths, data root and small filesystem helpers for the Host half. */
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** `host/host.mjs` stays one level below the package root after the build. */
export const PACKAGE_ROOT = resolve(here, '..');
export const PYTHON_SCRIPT = join(PACKAGE_ROOT, 'python', 'figure_stats.py');
export const ROUTE_PREFIX = '/dsh-figure-workbench';

export const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const VERSION_ID_PATTERN = /^v[0-9]{1,6}$/;
export const RECEIPT_ID_PATTERN = /^r-[a-z0-9-]{4,40}$/;
export const FOLDER_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._-]{3,79}$/;
export const EXPORT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function dataRoot(): string {
  const home = process.env.DSH_HOME ?? process.cwd();
  return join(home, 'figure-workbench');
}

export function projectDir(projectId: string): string {
  return join(dataRoot(), 'projects', projectId);
}

export function tmpDir(): string {
  return join(dataRoot(), 'tmp');
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

export function sanitizeFileBase(name: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim();
  return (base.length === 0 ? 'table.csv' : base).slice(0, 80);
}

export function looksLikeCsv(name: string): boolean {
  return /\.csv$/i.test(name.trim());
}
