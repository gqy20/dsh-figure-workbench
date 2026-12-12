import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'csv-parse/sync';
import type { RecordRow, Profile, Source } from '../shared/research';

function jsonTable(text: string, lines: boolean): unknown[][] {
  const data: unknown = lines
    ? text
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l))
    : JSON.parse(text);
  if (!Array.isArray(data) || data.some((r) => !r || typeof r !== 'object' || Array.isArray(r)))
    throw Error('JSON 需要对象数组，JSONL 每条记录需要一个对象');
  const keys = new Set<string>();
  for (const row of data) {
    for (const k of Object.keys(row)) keys.add(k);
    if (keys.size > 256 || data.length > 10000) throw Error('表格超过 256 列或 10000 条记录');
  }
  const header = [...keys];
  return [header, ...data.map((r) => header.map((k) => (Object.hasOwn(r, k) ? r[k] : null)))];
}
function cell(value: unknown): string {
  if (value == null) return '';
  if (
    typeof value === 'object' ||
    (typeof value === 'number' &&
      (!Number.isFinite(value) || (!Number.isSafeInteger(value) && Number.isInteger(value))))
  )
    throw Error('内置模式只支持平面表格，请将嵌套字段或大整数转为字符串');
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return String(value);
}

export async function inspect(dir: string, files: Source[]) {
  const rows: RecordRow[] = [],
    profiles: Profile[] = [];
  for (const [file, source] of files.entries()) {
    const raw = await readFile(join(dir, 'input-' + file));
    if (createHash('sha256').update(raw).digest('hex') !== source.sha256)
      throw Error(source.name + ' 原件指纹已变化');
    const ext = source.name.toLowerCase().split('.').pop();
    if (ext === 'xlsx')
      throw Error('内置模式暂不读取 XLSX。可把工作表另存为 CSV 或 TSV 后导入，或安装 uv 后重试。');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    const json = ext === 'json' || ext === 'jsonl';
    const table: unknown[][] = json
      ? jsonTable(text, ext === 'jsonl')
      : parse(text, {
          delimiter: ext === 'tsv' ? '\t' : ',',
          relax_column_count: true,
          max_record_size: 1024 * 1024,
          to: 10002,
          on_record: (r: string[]) => {
            if (r.length > 256) throw Error('输入超过 256 列');
            return r;
          },
        });
    const columns = (table[0] ?? []).map((k) => String(k).trim());
    if (
      !columns.length ||
      columns.some((k) => !k) ||
      columns.length > 256 ||
      new Set(columns).size !== columns.length
    )
      throw Error(source.name + ' 表头为空、重复或超过 256 列');
    if (rows.length + table.length - 1 > 10000) throw Error('项目最多支持 10000 条记录');
    const missing = Object.fromEntries(columns.map((k) => [k, 0]));
    for (let i = 1; i < table.length; i++) {
      const cells = table[i];
      if (cells.length > columns.length) throw Error(source.name + ' 第 ' + (i + 1) + ' 条记录超出表头列数');
      const raw = Object.fromEntries(
        columns.map((key, j) => {
          const value = cell(cells[j]);
          if (!value.trim()) missing[key]++;
          return [key, value];
        }),
      );
      rows.push({ id: rows.length + 1, file, sheet: '', row: json ? i : i + 1, raw });
    }
    profiles.push({ file, sheet: '', columns, count: table.length - 1, missing });
  }
  if (!rows.length) throw Error('没有可用记录');
  return { rows, profiles };
}

export function cleanCsv(rows: RecordRow[]) {
  const quote = (value: string | number) => {
    if (typeof value === 'string' && /^\s*[=+\-@]/.test(value)) value = "'" + value;
    const str = String(value);
    return /[",\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str;
  };
  return (
    '\ufeffrecord,x,y,series\r\n' +
    rows
      .flatMap((r) =>
        r.mapped ? [[r.id, r.mapped.x, r.mapped.y, r.mapped.series].map(quote).join(',') + '\r\n'] : [],
      )
      .join('')
  );
}
