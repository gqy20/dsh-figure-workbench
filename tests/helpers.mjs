import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const PYTHON = join(ROOT, 'python', 'figure_stats.py');
export const LESSON9 = join(ROOT, 'examples', 'lesson9.csv');
export const DEMO_B = join(ROOT, 'examples', 'demo-b.csv');

let sequence = 0;
const created = [];

export async function tempDir(label) {
  const directory = await mkdtemp(join(tmpdir(), `dshfw-${label}-`));
  created.push(directory);
  return directory;
}

export async function cleanupTemps() {
  for (const directory of created.splice(0)) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function writeRequest(directory, request) {
  sequence += 1;
  const path = join(directory, `request-${sequence}.json`);
  await writeFile(path, JSON.stringify(request, null, 2), 'utf8');
  return path;
}

function runToFiles(args, outPath, errPath) {
  return new Promise((resolve, reject) => {
    const outFd = openSync(outPath, 'w');
    const errFd = openSync(errPath, 'w');
    const child = spawn('uv', args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', outFd, errFd],
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('python stats timeout'));
    }, 60_000);
    child.on('error', (error) => {
      clearTimeout(timer);
      closeSync(outFd);
      closeSync(errFd);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      closeSync(outFd);
      closeSync(errFd);
      resolve(code);
    });
  });
}

export async function runStats(request) {
  const directory = await tempDir('stats');
  const requestPath = await writeRequest(directory, request);
  const outPath = join(directory, 'stdout.json');
  const errPath = join(directory, 'stderr.txt');
  const code = await runToFiles(
    ['run', '--no-project', 'python', PYTHON, '--request', requestPath],
    outPath,
    errPath,
  );
  const stdout = await readFile(outPath, 'utf8');
  if (code !== 0) {
    throw new Error(`python stats exited ${code}: ${await readFile(errPath, 'utf8')}`);
  }
  return JSON.parse(stdout);
}

export async function lesson9Bytes() {
  return readFile(LESSON9);
}

export function parseLesson9(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = {};
    header.forEach((name, index) => {
      row[name] = cells[index];
    });
    return row;
  });
}
