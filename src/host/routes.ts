/**
 * HTTP surface of the plugin, mounted on the Host web server under
 * `/dsh-figure-workbench`. Loopback only; JSON in, JSON out.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  diffLines,
  figureScriptText,
  mergeFigure,
  normalizeFigure,
  validateScriptPatch,
} from '../shared/figure.js';
import type {
  SelectedObject,
  StatsReceipt,
  VersionRecord,
} from '../shared/types.js';
import {
  activateProject,
  activateVersion,
  appendRun,
  buildBundle,
  computeReceipt,
  createProject,
  datasetPath,
  ensureSeeded,
  listProjects,
  loadProject,
  readDefinitions,
  readMeta,
  readReceipt,
  readRuns,
  readVersionRuns,
  readVersions,
  saveVersion,
  sha256,
  updateProjectConfig,
} from './store.js';
import type { ProjectFile } from './store.js';
import {
  EXPORT_NAME_PATTERN,
  FOLDER_PATTERN,
  PACKAGE_ROOT,
  PROJECT_ID_PATTERN,
  ROUTE_PREFIX,
  VERSION_ID_PATTERN,
  ensureDir,
  projectDir,
  tmpDir,
} from './paths.js';
import { runPythonStats } from './python.js';
import { generateScript, modelStatus } from './model.js';
import { evaluateExport, evidenceSnapshot, missingSummary } from './guard.js';
import { readArchive, plotSource } from './archive.js';
import { writeExport } from './export.js';

const BODY_LIMIT = 20 * 1024 * 1024;

/** Fixed allow-list: the panel may read these two bundled sources, nothing else. */
const SOURCE_FILES = {
  figure: { path: 'src/shared/figure.ts', language: 'typescript' },
  stats: { path: 'python/figure_stats.py', language: 'python' },
} as const;

interface WebServerLike {
  register(route: {
    kind: 'prefix';
    path: string;
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
  }): () => void;
}

export interface HostContext {
  webServer: WebServerLike;
}

function isLoopback(address: string | undefined): boolean {
  if (typeof address !== 'string') return false;
  return address === '::1' || address === '127.0.0.1' || address.startsWith('127.') || address.startsWith('::ffff:127.');
}

function reply(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function failure(res: ServerResponse, error: unknown, fallback = 400): void {
  const record = error as { message?: string; code?: string; details?: unknown } | undefined;
  const code = typeof record?.code === 'string' ? record.code : 'bad-request';
  const status = code.endsWith('not-found') ? 404 : code === 'source-changed' ? 409 : fallback;
  reply(res, status, {
    ok: false,
    code,
    message: record?.message ?? String(error),
    details: record?.details ?? null,
  });
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > BODY_LIMIT) throw Object.assign(new Error('请求体超过 20 MiB'), { code: 'too-large' });
    chunks.push(buffer);
  }
  if (total === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw Object.assign(new Error('请求体必须是 JSON 对象'), { code: 'bad-json' });
  }
  return parsed as Record<string, unknown>;
}

function segmentsOf(req: IncomingMessage): string[] {
  const url = new URL(req.url ?? '/', 'http://loopback');
  const path = url.pathname;
  if (!path.startsWith(ROUTE_PREFIX)) return [];
  return path
    .slice(ROUTE_PREFIX.length)
    .split('/')
    .filter((part) => part.length > 0)
    .map((part) => decodeURIComponent(part));
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function versionOf(versions: VersionRecord[], id: string): VersionRecord {
  const version = versions.find((entry) => entry.id === id);
  if (version === undefined) throw Object.assign(new Error('版本不存在'), { code: 'version-not-found' });
  return version;
}

function sameList(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sameSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const set = new Set(left);
  if (set.size !== right.length) return false;
  return right.every((value) => set.has(value));
}

function selectedOf(raw: unknown): SelectedObject {
  if (typeof raw !== 'object' || raw === null) return { kind: 'none' };
  const record = raw as Record<string, unknown>;
  if (record.kind === 'sample' && typeof record.sampleId === 'string') {
    return { kind: 'sample', sampleId: record.sampleId, group: asString(record.group) };
  }
  if (record.kind === 'group' && typeof record.group === 'string') {
    return { kind: 'group', group: record.group };
  }
  return { kind: 'none' };
}

export function applyRoutes(ctx: HostContext): () => void {
  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      if (!isLoopback(req.socket?.remoteAddress)) {
        reply(res, 403, { ok: false, code: 'loopback-only', message: '只允许本机访问' });
        return;
      }
      try {
        await route(req, res);
      } catch (error) {
        if (error instanceof SyntaxError) {
          reply(res, 400, { ok: false, code: 'bad-json', message: `JSON 解析失败：${error.message}` });
          return;
        }
        failure(res, error);
      }
    },
  });
  return () => {
    try {
      dispose();
    } catch {
      // The route is already gone.
    }
  };
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await ensureSeeded();
  const parts = segmentsOf(req);
  const method = req.method ?? 'GET';

  if (parts.length === 1 && parts[0] === 'state' && method === 'GET') {
    const meta = await readMeta();
    reply(res, 200, {
      ok: true,
      projects: await listProjects(),
      lastProjectId: meta.lastProjectId,
      model: modelStatus(),
      prefix: ROUTE_PREFIX,
    });
    return;
  }

  if (parts.length === 2 && parts[0] === 'import' && parts[1] === 'inspect' && method === 'POST') {
    const body = await readJson(req);
    const csvText = asString(body.csvText);
    if (csvText.trim().length === 0) {
      reply(res, 400, { ok: false, code: 'empty-csv', message: 'CSV 内容为空' });
      return;
    }
    const header = parseHeader(csvText);
    if (header.length < 2) {
      reply(res, 400, { ok: false, code: 'bad-header', message: 'CSV 至少需要两列（样本编号与分组）' });
      return;
    }
    const requested = typeof body.mapping === 'object' && body.mapping !== null ? (body.mapping as Record<string, unknown>) : null;
    const mapping = {
      sampleId: asString(requested?.sampleId) || header[0],
      group: asString(requested?.group) || header[1],
      value: asString(requested?.value) || (header[2] ?? ''),
    };
    if (!mapping.value || !header.includes(mapping.sampleId) || !header.includes(mapping.group) || !header.includes(mapping.value)) {
      reply(res, 400, { ok: false, code: 'bad-mapping', message: '列映射必须指向 CSV 中存在的列', details: { header } });
      return;
    }
    await ensureDir(tmpDir());
    const temp = join(tmpDir(), `inspect-${randomUUID()}.csv`);
    await writeFile(temp, csvText, 'utf8');
    try {
      const report = await runPythonStats({
        input: temp,
        mapping,
        groups: [],
        exclude: [],
        primaryPair: null,
      });
      if (!report.ok) {
        reply(res, 200, { ok: false, header, mapping, code: report.error?.code ?? 'inspect-failed', message: report.error?.message ?? '无法读取这份数据表', details: report.error?.details });
        return;
      }
      reply(res, 200, {
        ok: true,
        header,
        mapping,
        groups: report.groupOrder,
        samples: report.samples.map((sample) => ({
          sampleId: sample.sampleId,
          group: sample.group,
          value: sample.value,
        })),
        invalid: report.invalid,
        effective: report.effective,
      });
    } finally {
      await unlink(temp).catch(() => undefined);
    }
    return;
  }

  if (parts.length === 1 && parts[0] === 'projects' && method === 'POST') {
    const body = await readJson(req);
    const bundle = await createProject({
      name: asString(body.name),
      description: asString(body.description),
      fileName: asString(body.fileName),
      csvText: asString(body.csvText),
      mapping: (body.mapping ?? {}) as ProjectFile['mapping'],
      groupOrder: Array.isArray(body.groupOrder) ? (body.groupOrder as string[]) : [],
      groupColors: (body.groupColors ?? {}) as Record<string, string>,
      primaryPair: (body.primaryPair ?? null) as [string, string] | null,
      evidence: Array.isArray(body.evidence) ? (body.evidence as never[]) : [],
      evidenceFields: Array.isArray(body.evidenceFields) ? (body.evidenceFields as string[]) : [],
      agentsMd: asString(body.agentsMd) || (await readFile(join(PACKAGE_ROOT, 'AGENTS.md'), 'utf8').catch(() => '')),
    });
    reply(res, 200, { ok: true, ...bundle });
    return;
  }

  if (parts.length >= 2 && parts[0] === 'projects' && PROJECT_ID_PATTERN.test(parts[1])) {
    const projectId = parts[1];
    const project = await loadProject(projectId);

    if (parts.length === 2 && method === 'GET') {
      reply(res, 200, { ok: true, ...(await buildBundle(projectId)) });
      return;
    }

    if (parts.length === 3 && parts[2] === 'activate' && method === 'POST') {
      await activateProject(projectId);
      reply(res, 200, { ok: true, ...(await buildBundle(projectId)) });
      return;
    }

    if (parts.length === 3 && parts[2] === 'config' && method === 'PATCH') {
      const body = await readJson(req);
      const bundle = await updateProjectConfig(projectId, {
        description: typeof body.description === 'string' ? body.description : undefined,
        groupColors: typeof body.groupColors === 'object' && body.groupColors !== null ? (body.groupColors as Record<string, string>) : undefined,
        primaryPair:
          body.primaryPair === null
            ? null
            : Array.isArray(body.primaryPair) && body.primaryPair.length === 2
              ? (body.primaryPair as [string, string])
              : undefined,
        requirements:
          typeof body.requirements === 'object' && body.requirements !== null
            ? (body.requirements as ProjectFile['requirements'])
            : undefined,
        evidence: Array.isArray(body.evidence) ? (body.evidence as ProjectFile['evidence']) : undefined,
      });
      reply(res, 200, { ok: true, ...bundle });
      return;
    }

    if (parts.length === 3 && parts[2] === 'runs' && method === 'GET') {
      reply(res, 200, { ok: true, runs: await readRuns(project, Infinity) });
      return;
    }

    if (parts.length === 3 && parts[2] === 'definitions' && method === 'GET') {
      reply(res, 200, { ok: true, definitions: await readDefinitions(project) });
      return;
    }

    if (parts.length === 5 && parts[2] === 'versions' && VERSION_ID_PATTERN.test(parts[3]) &&
        ['plot.py', 'figure.ts', 'figure_stats.py'].includes(parts[4]) && method === 'GET') {
      const version = versionOf(await readVersions(project), parts[3]);
      const frozen = await readArchive(version);
      const name = parts[4];
      const kind = name === 'plot.py' ? 'plot' : name === 'figure.ts' ? 'figure' : 'stats';
      const archived = !!frozen && typeof frozen[name] === 'string';
      const text = archived ? frozen[name] : kind === 'plot'
        ? await plotSource(project, version, await readReceipt(project, version.receiptId))
        : await readFile(join(PACKAGE_ROOT, SOURCE_FILES[kind].path), 'utf8');
      reply(res, 200, { ok: true, kind, language: kind === 'figure' ? 'typescript' : 'python',
        archived, path: `${project.id}/${version.id}/${name}`, text });
      return;
    }

    if (parts.length === 4 && parts[2] === 'source' && method === 'GET') {
      const kind = parts[3];
      if (kind !== 'figure' && kind !== 'stats') {
        reply(res, 404, { ok: false, code: 'not-found', message: '只提供绘图实现与统计脚本两个固定文件' });
        return;
      }
      const entry = SOURCE_FILES[kind];
      const text = await readFile(join(PACKAGE_ROOT, entry.path), 'utf8').catch(() => undefined);
      if (text === undefined) {
        reply(res, 404, { ok: false, code: 'source-missing', message: '随包源码没有找到' });
        return;
      }
      reply(res, 200, { ok: true, kind, path: entry.path, language: entry.language, text });
      return;
    }

    if (parts.length === 3 && parts[2] === 'exclude' && method === 'POST') {
      const body = await readJson(req);
      const versionId = asString(body.versionId);
      const sampleId = asString(body.sampleId);
      if (!VERSION_ID_PATTERN.test(versionId)) throw Object.assign(new Error('版本 id 无效'), { code: 'bad-version' });
      const versions = await readVersions(project);
      const parent = versionOf(versions, versionId);
      const parentReceipt = await readReceipt(project, parent.receiptId);
      if (parent.exclude.includes(sampleId)) {
        throw Object.assign(new Error(`样本 ${sampleId} 已在该版本的剔除清单中`), { code: 'already-excluded' });
      }
      const known = new Set(parentReceipt.samples.map((sample) => sample.sampleId));
      if (!known.has(sampleId)) {
        throw Object.assign(new Error(`样本 ${sampleId} 不在该版本的有效样本中`), { code: 'unknown-sample' });
      }
      const exclude = [...parent.exclude, sampleId];
      const definitions = await readDefinitions(project);
      const receipt = await computeReceipt(project, exclude);
      await appendRun(project, definitions, {
        action: 'figure.recomputed',
        label: `排除后重算：${sampleId}`,
        hookId: 'figure.recomputed',
        versionId: parent.id,
        details: {
          exclude,
          receiptId: receipt.id,
          samples: receipt.sampleIds.length,
          primary: receipt.primary?.key ?? null,
          p: receipt.primary?.p ?? null,
          inputSha256: receipt.inputSha256,
        },
      });
      await appendRun(project, definitions, {
        action: 'sample.excluded',
        label: `排除样本 ${sampleId}`,
        hookId: 'sample.excluded',
        versionId: parent.id,
        details: {
          sampleId,
          fromVersion: parent.id,
          exclude,
          receiptId: receipt.id,
          originalSamples: parentReceipt.sampleIds.length,
          branchSamples: receipt.sampleIds.length,
        },
      });
      const figure = normalizeFigure({ ...parent.figure, exclude: receipt.excluded }, project.groupOrder);
      const version = await saveVersion(project, definitions, {
        parentId: parent.id,
        figure,
        kind: 'exclusion',
        title: `排除 ${sampleId}`,
        note: `从 ${parent.id} 另算的独立分支，原版保留。`,
        receipt,
        scriptSource: 'manual',
        model: null,
      });
      reply(res, 200, {
        ok: true,
        compare: {
          left: { version: parent, receipt: parentReceipt },
          right: { version, receipt },
        },
        ...(await buildBundle(projectId)),
      });
      return;
    }

    if (parts.length === 3 && parts[2] === 'versions' && method === 'POST') {
      const body = await readJson(req);
      const versions = await readVersions(project);
      const parentId = asString(body.parentId) || versions.at(-1)?.id || null;
      const parent = parentId === null ? undefined : versionOf(versions, parentId);
      const definitions = await readDefinitions(project);
      const figure = normalizeFigure(body.figure, project.groupOrder);
      const parentReceipt = parent === undefined ? undefined : await readReceipt(project, parent.receiptId);
      let receipt: StatsReceipt;
      if (
        parentReceipt !== undefined &&
        sameSet(parentReceipt.excluded, figure.exclude) &&
        parentReceipt.inputSha256 === project.dataset.sha256
      ) {
        receipt = parentReceipt;
      } else {
        receipt = await computeReceipt(project, figure.exclude);
        await appendRun(project, definitions, {
          action: 'figure.recomputed',
          label: '保存前重算',
          hookId: 'figure.recomputed',
          versionId: parent?.id ?? null,
          details: { exclude: figure.exclude, receiptId: receipt.id, primary: receipt.primary?.key ?? null },
        });
      }
      const kind = parentReceipt !== undefined && sameSet(parentReceipt.excluded, figure.exclude) ? 'appearance' : 'exclusion';
      const version = await saveVersion(project, definitions, {
        parentId: parent?.id ?? null,
        figure,
        kind,
        title: asString(body.title) || (kind === 'appearance' ? '外观版本' : '重算版本'),
        note: asString(body.note),
        receipt,
        scriptSource: 'manual',
        model: null,
      });
      reply(res, 200, { ok: true, version, ...(await buildBundle(projectId)) });
      return;
    }

    if (parts.length === 5 && parts[2] === 'versions' && VERSION_ID_PATTERN.test(parts[3]) && parts[4] === 'activate' && method === 'POST') {
      reply(res, 200, { ok: true, ...(await activateVersion(projectId, parts[3])) });
      return;
    }

    if (parts.length === 4 && parts[2] === 'script' && parts[3] === 'preview' && method === 'POST') {
      const body = await readJson(req);
      const versions = await readVersions(project);
      const parent = versionOf(versions, asString(body.parentVersionId));
      const receipt = await readReceipt(project, parent.receiptId);
      const definitions = await readDefinitions(project);
      const instruction = asString(body.instruction).trim().slice(0, 2000);
      if (instruction.length === 0) throw Object.assign(new Error('指令为空'), { code: 'empty-instruction' });
      const selected = selectedOf(body.selected);
      const result = await generateScript({
        instruction,
        selected,
        groupOrder: project.groupOrder,
        valueColumn: project.mapping.value,
        primary: receipt.primary,
        currentScript: parent.figure as unknown as Record<string, unknown>,
        sampleIds: receipt.samples.map((sample) => sample.sampleId),
      });
      if (!result.ok) {
        await appendRun(project, definitions, {
          action: 'script.previewed',
          label: '脚本预览未完成',
          hookId: 'script.previewed',
          versionId: parent.id,
          details: {
            ok: false,
            code: result.code ?? null,
            message: result.message ?? null,
            selected,
            instruction,
            model: result.model?.name ?? null,
            promptVersion: result.model?.promptVersion ?? null,
            promptChars: result.model?.promptChars ?? null,
          },
        });
        reply(res, 200, {
          ok: false,
          code: result.code ?? 'model-failed',
          message: result.message ?? '模型没有返回可用脚本',
          raw: result.raw ?? null,
          model: result.model ?? null,
        });
        return;
      }
      const sampleIds = receipt.samples.map((sample) => sample.sampleId);
      const validation = validateScriptPatch(result.script, project.groupOrder, sampleIds);
      if (!validation.ok) {
        await appendRun(project, definitions, {
          action: 'script.previewed',
          label: '脚本校验未通过',
          hookId: 'script.previewed',
          versionId: parent.id,
          details: {
            ok: false,
            code: 'script-invalid',
            errors: validation.errors,
            selected,
            instruction,
            model: result.model?.name ?? null,
          },
        });
        reply(res, 200, {
          ok: false,
          code: 'script-invalid',
          message: '模型脚本没有通过受限校验，未应用任何改动。',
          errors: validation.errors,
          raw: result.raw ?? null,
          model: result.model ?? null,
        });
        return;
      }
      const merged = mergeFigure(parent.figure, result.script as Record<string, unknown>, project.groupOrder, sampleIds);
      const diff = diffLines(figureScriptText(parent.figure), figureScriptText(merged));
      await appendRun(project, definitions, {
        action: 'script.previewed',
        label: '脚本预览',
        hookId: 'script.previewed',
        versionId: parent.id,
        details: {
          ok: true,
          summary: result.summary ?? '',
          instruction,
          selected,
          changed: Object.keys(result.script ?? {}),
          marginal: merged.marginals,
          model: result.model?.name ?? null,
          promptVersion: result.model?.promptVersion ?? null,
          promptChars: result.model?.promptChars ?? null,
        },
      });
      reply(res, 200, {
        ok: true,
        summary: result.summary ?? '',
        script: result.script,
        figure: merged,
        diff,
        model: result.model,
        raw: result.raw,
      });
      return;
    }

    if (parts.length === 4 && parts[2] === 'script' && parts[3] === 'keep' && method === 'POST') {
      const body = await readJson(req);
      const versions = await readVersions(project);
      const parent = versionOf(versions, asString(body.parentVersionId));
      const receipt = await readReceipt(project, parent.receiptId);
      const definitions = await readDefinitions(project);
      const sampleIds = receipt.samples.map((sample) => sample.sampleId);
      const validation = validateScriptPatch(body.script, project.groupOrder, sampleIds);
      if (!validation.ok) {
        throw Object.assign(new Error(`脚本校验失败：${validation.errors.join('；')}`), {
          code: 'script-invalid',
          details: { errors: validation.errors },
        });
      }
      const merged = mergeFigure(parent.figure, body.script as Record<string, unknown>, project.groupOrder, sampleIds);
      const summary = asString(body.summary).slice(0, 120);
      const modelInfo =
        typeof body.model === 'object' && body.model !== null
          ? {
              model: asString((body.model as Record<string, unknown>).name, 'model'),
              promptVersion: asString((body.model as Record<string, unknown>).promptVersion, 'figure-script-v1'),
              summary,
            }
          : null;
      const version = await saveVersion(project, definitions, {
        parentId: parent.id,
        figure: merged,
        kind: 'script',
        title: summary.length > 0 ? `脚本：${summary}` : '脚本版本',
        note: `基于 ${parent.id} 的声明式脚本副本。`,
        receipt,
        scriptSource: 'model',
        model: modelInfo,
      });
      reply(res, 200, { ok: true, version, ...(await buildBundle(projectId)) });
      return;
    }

    if (parts.length === 3 && parts[2] === 'export' && method === 'POST') {
      const body = await readJson(req);
      const versions = await readVersions(project);
      const version = versionOf(versions, asString(body.versionId));
      const receipt = await readReceipt(project, version.receiptId).catch(() => undefined);
      const definitions = await readDefinitions(project);
      // Re-hash the source file that exists now; project metadata alone is history.
      const sourceBytes = await readFile(datasetPath(project)).catch(() => undefined);
      const sourceSha256 = sourceBytes === undefined ? undefined : sha256(sourceBytes);
      const guard = evaluateExport({ project, definitions, version, receipt, sourceSha256 });
      const snapshot = evidenceSnapshot(project, version.exclude);
      const exportAttemptId = `exp-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
      await appendRun(project, definitions, {
        action: 'export.guarded',
        label: guard.ok ? '导出放行' : '导出退回',
        hookId: 'export.guarded',
        versionId: version.id,
        details: {
          ok: guard.ok,
          attemptId: exportAttemptId,
          missing: guard.missing,
          checks: guard.checks,
          receiptId: version.receiptId,
          samples: version.sampleIds.length,
          excluded: version.exclude,
          evidenceSnapshot: snapshot,
        },
      });
      if (!guard.ok) {
        reply(res, 409, {
          ok: false,
          code: 'export-blocked',
          message: `导出退回：${missingSummary(guard.missing)}`,
          missing: guard.missing,
          checks: guard.checks,
          versionId: version.id,
          runs: await readRuns(project),
          receiptRuns: await readVersionRuns(project, version.id),
        });
        return;
      }
      const result = await writeExport({ project, definitions, version, receipt: receipt as StatsReceipt, guard });
      await appendRun(project, definitions, {
        action: 'export.files-written',
        label: '生成导出文件',
        hookId: 'export.guarded',
        versionId: version.id,
        details: {
          folder: result.folder,
          attemptId: exportAttemptId,
          files: result.files.map((file) => ({ name: file.name, sha256: file.sha256, bytes: file.bytes })),
        },
      });
      reply(res, 200, {
        ...result,
        ok: true,
        checks: guard.checks,
        runs: await readRuns(project),
        receiptRuns: await readVersionRuns(project, version.id),
      });
      return;
    }

    if (parts.length === 5 && parts[2] === 'exports' && method === 'GET') {
      const folder = parts[3];
      const name = parts[4];
      if (!FOLDER_PATTERN.test(folder) || !EXPORT_NAME_PATTERN.test(name)) {
        reply(res, 404, { ok: false, code: 'not-found', message: '文件不存在' });
        return;
      }
      const file = join(projectDir(projectId), 'exports', folder, basename(name));
      const bytes = await readFile(file).catch(() => undefined);
      if (bytes === undefined) {
        reply(res, 404, { ok: false, code: 'not-found', message: '文件不存在' });
        return;
      }
      const type = name.endsWith('.svg')
        ? 'image/svg+xml; charset=utf-8'
        : name.endsWith('.json')
          ? 'application/json; charset=utf-8'
          : name.endsWith('.csv') ? 'text/csv; charset=utf-8' : 'text/plain; charset=utf-8';
      res.writeHead(200, {
        'content-type': type,
        'cache-control': 'no-store',
        'content-length': bytes.byteLength,
      });
      res.end(bytes);
      return;
    }
  }

  reply(res, 404, { ok: false, code: 'not-found', message: `未知路由：${req.method} ${req.url}` });
}

function parseHeader(text: string): string[] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < first.length; index += 1) {
    const char = first[index];
    if (quoted) {
      if (char === '"') {
        if (first[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}
