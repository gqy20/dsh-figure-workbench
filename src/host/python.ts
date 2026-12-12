/**
 * The only statistics hop: write one JSON request, run the stdlib Python script
 * with uv or a local isolated interpreter, read one JSON document back. No model output
 * and no browser input ever becomes a command line here.
 */
import { executable, localPython } from './runtime.js';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ColumnMapping, PythonReport } from '../shared/types.js';
import { PACKAGE_ROOT, PYTHON_SCRIPT, ensureDir, tmpDir } from './paths.js';

const DEFAULT_COMMAND = 'uv run --no-cache python';
const TIMEOUT_MS = 30_000;
const OUTPUT_LIMIT = 8 * 1024 * 1024;

export interface StatsRequest {
  input: string;
  mapping: ColumnMapping;
  groups: string[];
  exclude: string[];
  primaryPair: [string, string] | null;
}

export function pythonCommand(): string[] {
  if (!process.env.FIGURE_WORKBENCH_PYTHON_CMD && !executable('uv')) {
    const command = localPython();
    if (!command) throw Error('分组统计需要 Python 3 或 uv。可在交互改图中直接导入表格，使用内置轻量模式。');
    return command;
  }
  const configured = process.env.FIGURE_WORKBENCH_PYTHON_CMD ?? DEFAULT_COMMAND;
  return configured
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
}

interface Execution {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/**
 * Capture through files instead of pipes: no pipe-buffer deadlock on a large
 * report, and the same code path works in confined host environments.
 */
async function execute(
  command: string[],
  args: string[],
  outPath: string,
  errPath: string,
): Promise<Execution> {
  const outFd = openSync(outPath, 'w');
  const errFd = openSync(errPath, 'w');
  try {
    return await new Promise<Execution>((resolve, reject) => {
      const child = spawn(command[0], [...command.slice(1), ...args], {
        cwd: PACKAGE_ROOT,
        env: process.env,
        windowsHide: true,
        stdio: ['ignore', outFd, errFd],
      });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, TIMEOUT_MS);
      child.on('error', (error) => {
        clearTimeout(timer);
        reject(new Error(`无法启动统计命令（${command[0]}）：${error.message}`));
      });
      child.on('close', async (code) => {
        clearTimeout(timer);
        const stdout = await readFile(outPath, 'utf8').catch(() => '');
        const stderr = await readFile(errPath, 'utf8').catch(() => '');
        resolve({
          code,
          stdout: stdout.slice(0, OUTPUT_LIMIT),
          stderr: stderr.slice(0, OUTPUT_LIMIT),
          timedOut,
        });
      });
    });
  } finally {
    closeSync(outFd);
    closeSync(errFd);
  }
}

export async function runPythonStats(request: StatsRequest): Promise<PythonReport> {
  await ensureDir(tmpDir());
  const id = randomUUID();
  const requestPath = join(tmpDir(), `stats-${id}.request.json`);
  const outPath = join(tmpDir(), `stats-${id}.out.json`);
  const errPath = join(tmpDir(), `stats-${id}.err.txt`);
  await writeFile(requestPath, JSON.stringify(request, null, 2), 'utf8');
  try {
    const command = pythonCommand();
    const execution = await execute(command, [PYTHON_SCRIPT, '--request', requestPath], outPath, errPath);
    if (execution.timedOut) {
      throw Object.assign(new Error('统计脚本超过 30 秒没有返回，已中止'), { code: 'python-timeout' });
    }
    let parsed: PythonReport | undefined;
    try {
      parsed = JSON.parse(execution.stdout) as PythonReport;
    } catch {
      parsed = undefined;
    }
    if (parsed === undefined) {
      const tail = execution.stderr.trim().split('\n').slice(-6).join('\n');
      throw Object.assign(
        new Error(
          `统计脚本没有返回可解析的 JSON（退出码 ${execution.code ?? '未知'}）${tail.length > 0 ? `：${tail}` : ''}`,
        ),
        { code: 'python-bad-output', details: { command: command.join(' '), exitCode: execution.code } },
      );
    }
    if (parsed.ok !== true) {
      parsed.error = parsed.error ?? { code: 'python-failed', message: '统计脚本返回失败', details: {} };
    }
    return parsed;
  } finally {
    await Promise.all([
      unlink(requestPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
      unlink(errPath).catch(() => undefined),
    ]);
  }
}
