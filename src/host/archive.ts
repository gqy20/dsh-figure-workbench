import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Plan, Research, Revision } from '../shared/research.js';
import { directory, hash, publishDirectory, readProjectFile, serialize, uid } from './storage.js';
import { statsFiles } from './welch.js';

export const runner = ['research.py', 'research.py.lock'];
export const projectRunner = ['project_env.py', 'worker.py', 'isolation.py'];
export const artifacts = (plan: Plan, python?: string) => [
  'request.json',
  'result.json',
  'table.json',
  'analysis.json',
  'validation.json',
  ...(plan.kind === 'table' ? [] : ['figure.svg']),
  'clean.csv',
  ...(plan.welch ? statsFiles : []),
  ...runner,
  ...(python && plan.mode !== 'full' ? ['.python-version'] : []),
  ...(python && plan.mode !== 'full' && !plan.welch ? ['replay.mjs'] : []),
  ...(plan.mode === 'full'
    ? [...projectRunner, 'analysis.py', 'pyproject.toml', 'uv.lock', '.python-version', 'environment.json']
    : []),
];

export async function writeExport(p: Research, v: Revision) {
  const root = directory(p.id),
    temp = join(root, 'pending-' + uid()),
    dest = join(root, 'export-' + v.id + '-' + uid().slice(0, 8));
  try {
    await mkdir(temp);
    const python = v.plan.mode === 'full' ? undefined : v.python;
    const names = [
      ...artifacts(v.plan, python),
      ...p.files.map((_, i) => 'input-' + i),
      ...(v.dropped ? ['review.json'] : []),
    ];
    for (const name of names) {
      const review = name === 'review.json' ? await readProjectFile(p, v.id + '/review.json') : null;
      if (name === 'review.json' && review === null) throw Error('复核记录已改变，请重新复核');
      const bytes = review === null ? await readFile(join(root, v.id, name)) : Buffer.from(review);
      const expected = v.hashes[name] ?? p.files[Number(name.split('-')[1])]?.sha256;
      if (expected && hash(bytes) !== expected) throw Error('复制时归档已改变');
      await mkdir(dirname(join(temp, name)), { recursive: true });
      await writeFile(join(temp, name), bytes);
    }
    const command = v.plan.mode === 'full' ? 'uv run --locked research.py' : 'node replay.mjs';
    const reviewHash = v.dropped ? hash(await readFile(join(temp, 'review.json'))) : undefined;
    await writeFile(
      join(temp, 'manifest.json'),
      serialize({ version: v, files: p.files, command, reviewHash, python }),
    );
    await writeFile(
      join(temp, 'README.txt'),
      (v.plan.mode === 'full'
        ? '完整科研模式需要 Windows AppContainer。analysis.py 为本次执行代码，uv.lock、.python-version 和 environment.json 记录依赖和解释器。请先核对代码和归档指纹。\n'
        : python
          ? `.python-version 记录留版时实际使用的 Python ${python}，复算使用同一解释器。缺少时先运行 uv python install ${python}。\n`
          : '') +
        (python || v.plan.welch
          ? 'replay.mjs 在临时目录从原件重算并核对归档指纹' +
            (v.plan.welch ? '和统计回执' : '') +
            '。运行器按脚本指纹缓存在用户目录，首次运行需要准备环境。\n'
          : '') +
        '在本目录执行 ' +
        command +
        ' 可重算。input-N 是原始文件，名称与指纹见 manifest.json。request.json 包含处理代码与规则。result.json 保存逐条映射与排除原因。请勿公开包含敏感数据的原始文件。',
    );
    await publishDirectory(temp, dest);
    return dest;
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
}
