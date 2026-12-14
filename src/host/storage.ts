import { randomUUID, createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { appendFile, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { dataRoot } from './paths.js';
import type { Journal, Research } from '../shared/research.js';

export const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
export const serialize = (value: unknown) => JSON.stringify(value, null, 2);
export const uid = () => randomUUID().replaceAll('-', '');
export const researchRoot = () => join(dataRoot(), 'research');
export const directory = (id: string) => {
  if (!/^w-[a-f0-9]{32}$/.test(id)) throw Error('无效项目');
  return join(researchRoot(), id);
};
export const workDir = (id: string) => join(directory(id), 'workspace');
export const projectConflict = () => Error('项目已在其他窗口更新，请重新打开项目后再操作');

const snapshots = new WeakMap<Research, string>();
const manifestName = 'project.json';
const backupName = 'project.prev.json';
const pendingName = 'project.pending.json';
type FileChange = { name: string; text: string };
type Pending = { base: string; next: string; files: { name: string; text: string | null }[] };
const writableFile = /^(workspace\/(AGENTS\.md|rules\/analysis\.md)|v[1-9]\d*\/review\.json)$/;

async function optionalText(path: string) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
}

function parseManifest(text: string | null, id: string) {
  if (text === null) return;
  try {
    const project = JSON.parse(text) as Research;
    if (project?.schemaVersion === 2 && project.id === id && Array.isArray(project.versions))
      return { project, text, digest: hash(text) };
  } catch {
    return;
  }
}

async function manifestState(id: string, dir = directory(id)) {
  const primary = await optionalText(join(dir, manifestName));
  const current = parseManifest(primary, id);
  if (current) return current;
  const backup = await optionalText(join(dir, backupName));
  const previous = parseManifest(backup, id);
  if (previous) return previous;
  if (primary !== null || backup !== null)
    throw Error('项目记录损坏或格式不匹配，无法读取完整版本。请从备份恢复或重新导入数据');
}

export async function loadManifest(id: string): Promise<Research> {
  const current = await manifestState(id);
  if (!current) throw Error('找不到项目');
  snapshots.set(current.project, current.digest);
  return current.project;
}

export function manifestDigest(project: Research) {
  return snapshots.get(project);
}

export async function publishDirectory(temp: string, dest: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(temp, dest);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (process.platform !== 'win32' || attempt >= 4 || (code !== 'EPERM' && code !== 'EBUSY')) throw error;
      await delay(40 * 2 ** attempt);
    }
  }
}

async function atomicWrite(path: string, text: string) {
  const temp = path + '.tmp-' + uid();
  try {
    const handle = await open(temp, 'wx');
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await publishDirectory(temp, path);
  } finally {
    await rm(temp, { force: true }).catch(() => undefined);
  }
}

function running(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

async function withWriter(dir: string, commit: () => Promise<void>) {
  const name = 'project.writer-' + process.pid + '-' + uid();
  const marker = join(dir, name);
  await mkdir(marker);
  try {
    for (const entry of await readdir(dir)) {
      const pid = /^project\.writer-([1-9]\d*)-[a-f0-9]{32}$/.exec(entry)?.[1];
      if (entry !== name && pid && running(Number(pid))) throw projectConflict();
    }
    await commit();
  } finally {
    await rm(marker, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function pendingWrite(dir: string): Promise<Pending | undefined> {
  const text = await optionalText(join(dir, pendingName));
  if (text === null) return;
  const pending = JSON.parse(text) as Pending;
  if (!pending.files.every(({ name }) => writableFile.test(name))) throw Error('无法恢复项目的待提交文件');
  return pending;
}

export async function readProjectFile(project: Research, name: string) {
  const dir = directory(project.id);
  const beforeChange = (pending: Pending | undefined) =>
    pending?.base === manifestDigest(project) ? pending?.files.find((file) => file.name === name) : undefined;
  const before = beforeChange(await pendingWrite(dir));
  if (before) return before.text;
  const text = await optionalText(join(dir, name));
  const during = beforeChange(await pendingWrite(dir));
  return during ? during.text : text;
}

async function recoverFiles(dir: string, digest: string | undefined) {
  const pending = await pendingWrite(dir);
  if (!pending) return;
  if (pending.next !== digest) {
    if (pending.base !== digest) throw Error('无法确认上次写入的基准版本');
    for (const before of pending.files) {
      const path = join(dir, before.name);
      if (await optionalText(path) === before.text) continue;
      if (before.text === null) await rm(path, { force: true });
      else await atomicWrite(path, before.text);
    }
  }
  await rm(join(dir, pendingName));
}

export async function persist(
  project: Research,
  options: { files?: FileChange[]; version?: { id: string; staging: string } } = {},
) {
  const dir = directory(project.id);
  const { files = [], version } = options;
  try {
    await withWriter(dir, async () => {
      const current = await manifestState(project.id, dir);
      if (current?.digest !== manifestDigest(project)) throw projectConflict();
      await recoverFiles(dir, current?.digest);
      const candidate = serialize(project);
      const next = hash(candidate);
      if (current?.digest === next && !files.length && !version) return;
      if (current) await atomicWrite(join(dir, backupName), current.text);
      const destination = version && join(dir, version.id);
      let published = false;
      try {
        if (files.length) {
          if (!current || files.some(({ name }) => !writableFile.test(name))) throw Error('无效的项目文件变更');
          const before = await Promise.all(files.map(async ({ name }) => ({ name, text: await optionalText(join(dir, name)) })));
          await atomicWrite(join(dir, pendingName), serialize({ base: current.digest, next, files: before }));
          for (const { name, text } of files) await atomicWrite(join(dir, name), text);
        }
        if (destination && version) {
          if (!/^v[1-9]\d*$/.test(version.id)) throw Error('无效版本');
          if (current?.project.versions.some((item) => item.id === version.id)) throw projectConflict();
          await rm(destination, { recursive: true, force: true });
          await publishDirectory(version.staging, destination);
          published = true;
        }
        await atomicWrite(join(dir, manifestName), candidate);
      } catch (error) {
        if (published && destination) await rm(destination, { recursive: true, force: true }).catch(() => undefined);
        if (files.length) await recoverFiles(dir, current?.digest).catch(() => undefined);
        throw error;
      }
      snapshots.set(project, next);
      if (files.length) await rm(join(dir, pendingName), { force: true }).catch(() => undefined);
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOSPC')
      throw Error('磁盘空间不足，项目未保存。请清理磁盘后重试', { cause: error });
    throw error;
  }
}

const counters = new Map<string, number>();
export async function journal(id: string) {
  const text = await optionalText(join(directory(id), 'events.jsonl'));
  return (text ?? '').trim().split('\n').filter(Boolean).slice(-150).flatMap((line) => {
    try {
      const entry = JSON.parse(line) as Journal;
      return typeof entry?.event === 'string' && typeof entry.time === 'string' ? [entry] : [];
    } catch {
      return [];
    }
  });
}
export async function activity(id: string, since?: number) {
  const tick = counters.get(id) ?? 0;
  if (since === tick) return { tick };
  return { tick, log: await journal(id) };
}
export async function log(id: string, event: string, message: string, version = '') {
  const entry = { time: new Date().toISOString(), event, message: message.slice(0, 6000), version };
  await appendFile(join(directory(id), 'events.jsonl'), '\n' + JSON.stringify(entry) + '\n').catch((error) => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOSPC') throw error;
  });
  counters.set(id, (counters.get(id) ?? 0) + 1);
}
