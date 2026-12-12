/**
 * Writes one auditable export folder: the static SVG, the exact statistics
 * receipt, the included/excluded sample list, and a manifest with SHA-256 of
 * every file. The SVG is rendered from the same shared layout as the preview.
 */
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { rulesSnapshot } from '../shared/figure.js';
import type {
  ExportFile,
  ExportResult,
  Project,
  ProjectDefinitions,
  StatsReceipt,
  VersionRecord,
} from '../shared/types.js';
import { digest, PLUGIN_NAME, PLUGIN_VERSION, readArchive, renderSavedSvg, renderSpec } from './archive.js';
import type { GuardResult } from './guard.js';
import { projectDir, ROUTE_PREFIX, ensureDir } from './paths.js';

export interface ExportWriteInput {
  project: Project;
  definitions: ProjectDefinitions;
  version: VersionRecord;
  receipt: StatsReceipt;
  guard: GuardResult;
}

export async function writeExport(input: ExportWriteInput): Promise<ExportResult> {
  const { project, definitions, version, receipt, guard } = input;
  if (!guard.ok) throw Object.assign(new Error('导出检查未通过'), { code: 'export-blocked' });
  const frozen = await readArchive(version);
  const svg = frozen ? frozen['figure.svg'] : renderSavedSvg(renderSpec(project, version, receipt));
  const folder = `${new Date().toISOString().replace(/[:.]/g, '-')}-${version.id}-${randomUUID().slice(0, 8)}`;
  const directory = join(projectDir(project.id), 'exports', folder);
  const receiptText = `${JSON.stringify(receipt, null, 2)}\n`;
  const included = new Set(version.sampleIds);
  const csvLines = ['sample_id,group,value,included,excluded'];
  for (const sample of receipt.samples) {
    csvLines.push(
      [
        sample.sampleId,
        sample.group,
        String(sample.value),
        included.has(sample.sampleId) ? 'yes' : 'no',
        version.exclude.includes(sample.sampleId) ? 'yes' : 'no',
      ]
        .map((cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell))
        .join(','),
    );
  }
  const csv = `${csvLines.join('\n')}\n`;

  const manifest = {
    schemaVersion: 1,
    plugin: { name: PLUGIN_NAME, version: PLUGIN_VERSION },
    reproduction: { status: frozen ? 'archived' : 'legacy-reconstructed', archiveSha256: version.archive?.sha256 ?? null,
      rendererVersion: version.archive?.rendererVersion ?? PLUGIN_VERSION, receiptId: receipt.id },
    generatedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: version.archive?.view.name ?? project.name,
      dataset: { name: project.dataset.name, sha256: project.dataset.sha256, bytes: project.dataset.bytes },
    },
    version: {
      id: version.id,
      parentId: version.parentId,
      kind: version.kind,
      title: version.title,
      note: version.note,
      createdAt: version.createdAt,
    },
    samples: {
      included: version.sampleIds,
      excluded: version.exclude,
      counts: {
        included: version.sampleIds.length,
        excluded: version.exclude.length,
        invalid: receipt.invalid.length,
      },
    },
    comparison: receipt.primary,
    groupStats: receipt.groupStats,
    pairs: receipt.pairs,
    requirements: project.requirements,
    evidence: project.evidence.filter((record) => version.exclude.includes(record.sampleId)),
    checks: guard.checks,
    rules: rulesSnapshot(definitions),
  };

  const payload: Record<string, string> = {
    'figure.svg': svg, 'receipt.json': receiptText, 'samples.csv': csv, ...frozen,
  };
  const hashes = Object.fromEntries(Object.entries(payload).map(([name, text]) => [name, digest(text)]));
  const finalManifest = { ...manifest, files: hashes };
  payload['manifest.json'] = JSON.stringify(finalManifest, null, 2) + '\n';
  const stage = join(projectDir(project.id), 'exports', '.pending-' + randomUUID());
  const files: ExportFile[] = [];
  await ensureDir(stage);
  try {
    for (const [name, text] of Object.entries(payload)) {
      const path = join(stage, name);
      await writeFile(path, text, 'utf8');
      const sha256 = digest(text);
      if (digest(await readFile(path)) !== sha256) throw new Error('导出写入校验失败：' + name);
      files.push({ name, bytes: Buffer.byteLength(text), sha256,
        url: `${ROUTE_PREFIX}/projects/${encodeURIComponent(project.id)}/exports/${folder}/${name}` });
    }
    await rename(stage, directory);
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
  return { ok: true, folder, versionId: version.id, files, manifest: finalManifest };
}
