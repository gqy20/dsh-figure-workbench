import { Monty } from '@pydantic/monty/wasm';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect, cleanCsv } from './data';
import { render } from './render';
import type { Plan, Point, Output, RecordRow, Source } from '../shared/research';

function number(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('需要有限数值');
  return value;
}

async function transform(rows: RecordRow[], files: Source[], plan: Plan, check: string, signal?: AbortSignal) {
  if (plan.mode === 'full') throw Error('完整科研模式需要 uv，不能以内置模式运行');
  const pool = await Monty.create({ maxProcesses: 1 });
  const deadline = Date.now() + 120000;
  async function evaluate(code: string, inputs: Record<string, unknown>) {
    signal?.throwIfAborted();
    if (Date.now() > deadline) throw Error('处理超过两分钟，请拆分数据');
    const session = await pool.checkout({
      limits: { maxMemory: 8_000_000, maxFeedDurationSecs: 0.4, maxRecursionDepth: 64, maxTotalSleepSecs: 0 },
    });
    try {
      return await session.feedRun(code, { inputs, printCallback: () => {} });
    } finally {
      await session.close();
    }
  }
  try {
    const dropped: Output['dropped'] = [],
      points: Point[] = [];
    const groups = new Map<string, RecordRow[]>();
    const excluded = new Map(
      plan.exclusions?.flatMap((step) => step.records.map((id) => [id, step.reason] as const)),
    );
    const grouped = !!plan.reduce.trim();
    for (const r of rows) {
      const { id } = r;
      if (excluded.has(id)) {
        dropped.push({ id, reason: excluded.get(id)! });
        continue;
      }
      try {
        const item = await evaluate(plan.map, {
          row: r.raw,
          file: files[r.file].name,
          sheet: r.sheet,
          index: id,
        });
        if (!(item instanceof Map)) throw Error('每行需要返回绘图值或排除原因');
        if (item.has('drop')) {
          const reason = item.get('drop');
          if (typeof reason !== 'string' || !reason.trim()) throw Error('跳过记录时必须说明原因');
          dropped.push({ id, reason: reason.trim().slice(0, 500) });
          continue;
        }
        const rawX = item.get('x');
        const x = typeof rawX === 'string' ? rawX : number(rawX);
        if (String(x).length > 200) throw Error('横坐标文本过长');
        const series = String(item.get('series') ?? '').slice(0, 128);
        r.mapped = { x, y: number(item.get('y')), series };
        const key = JSON.stringify([series, x, grouped ? null : id]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(r);
      } catch (e) {
        throw Error('记录 ' + id + ' · ' + String(e));
      }
    }
    if (!groups.size || groups.size > 3000)
      throw Error(groups.size ? '超过 3000 个图形对象，请先聚合' : '全部记录被过滤，请检查字段和处理脚本');
    for (const group of groups.values()) {
      const { series, x } = group[0].mapped!;
      const ys = group.map((r) => r.mapped!.y);
      const y = grouped ? number(await evaluate(plan.reduce, { ys, x, series })) : ys[0];
      points.push({ id: 'p' + (points.length + 1), series, x, y, records: group.map((r) => r.id) } as Point);
    }
    const analysis: Record<string, number> = Object.create(null);
    if (plan.analysis?.trim()) {
      const summary = await evaluate(plan.analysis, { points, ys: points.map((p) => p.y) });
      if (!(summary instanceof Map) || summary.size > 100)
        throw Error('统计脚本须返回指标名到数值的字典（最多 100 项）');
      for (const [key, value] of summary) {
        if (typeof key !== 'string' || key.length >= 200) throw Error('指标名无效');
        analysis[key] = number(value);
      }
    }
    const verdict = await evaluate(check, {
      points,
      dropped,
      total: rows.length,
      plan,
      analysis: { ...analysis },
    });
    if (verdict !== true && (typeof verdict !== 'string' || !verdict.trim()))
      throw Error('导出规则应返回 True 或退回原因字符串');
    return { points, grouped, dropped, analysis: { ...analysis }, verdict: verdict as true | string };
  } finally {
    await pool.close();
  }
}

export async function runPortable(dir: string, signal?: AbortSignal) {
  const { files, plan, check } = JSON.parse(await readFile(join(dir, 'request.json'), 'utf8'));
  const source = await inspect(dir, files);
  const runtime = { engine: 'Monty WASM', monty: '1.7.0', renderer: 'SVG' };
  let result: unknown = { ...source, runtime };
  if (plan) {
    const output: Output = { ...source, ...(await transform(source.rows, files, plan, check, signal)) };
    const svg = render(output, plan);
    result = { ...output, runtime };
    await writeFile(join(dir, 'clean.csv'), cleanCsv(output.rows));
    await writeFile(join(dir, 'figure.svg'), svg);
  }
  const text = JSON.stringify(result);
  if (text.length > 16_000_000) throw Error('结果过大，请拆分项目');
  await writeFile(join(dir, 'result.json'), text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runPortable(process.cwd());
}
