/**
 * Receipt strip derivation.
 *
 * Everything is read from the current project's stored versions and run log:
 * the version pair, effective sample counts, guard verdict, evidence snapshot
 * written at export time, and the files-written event. No sample ids, sources
 * or counts are hard-coded, and history without a snapshot is never backfilled
 * from today's project configuration.
 */
import type {
  EvidenceRecord,
  ExportCheck,
  ExportFile,
  ExportMissing,
  Project,
  RunEntry,
  VersionRecord,
} from './types.js';

const ROUTE_PREFIX = '/dsh-figure-workbench';

const KIND_LABEL: Record<VersionRecord['kind'], string> = {
  base: '全样本',
  appearance: '外观',
  exclusion: '排除分支',
  script: '脚本',
};

export interface EvidenceSnapshotEntry {
  sampleId: string;
  record: EvidenceRecord | null;
}

export interface ReceiptRejection {
  missing: ExportMissing[];
  checks: ExportCheck[];
  /** True when the historical guard run predates evidence-source snapshots. */
  snapshotMissing: boolean;
  at: string;
}

export interface ReceiptPass {
  folder: string;
  files: ExportFile[];
  checks: ExportCheck[];
  sources: string[];
  snapshotMissing: boolean;
  included: number;
  at: string;
}

export interface VersionReceiptSummary {
  versionId: string;
  receiptId: string;
  included: number;
  statusLine: string;
  rejection: ReceiptRejection | null;
  pass: ReceiptPass | null;
  /** Guard passed but no files-written event exists, so nothing is claimed. */
  guardPassedWithoutFiles: boolean;
}

function snapshotOf(details: Record<string, unknown>): EvidenceSnapshotEntry[] | null {
  const raw = details.evidenceSnapshot;
  if (!Array.isArray(raw)) return null;
  const entries: EvidenceSnapshotEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.sampleId !== 'string') continue;
    const evidence = record.record;
    if (evidence === null || typeof evidence !== 'object') {
      entries.push({ sampleId: record.sampleId, record: null });
      continue;
    }
    const value = evidence as Record<string, unknown>;
    entries.push({
      sampleId: record.sampleId,
      record: {
        sampleId: record.sampleId,
        status:
          value.status === 'documented' || value.status === 'not-required' || value.status === 'missing'
            ? value.status
            : 'missing',
        device: typeof value.device === 'string' ? value.device : '',
        failure: typeof value.failure === 'string' ? value.failure : '',
        source: typeof value.source === 'string' ? value.source : '',
        recordedAt: typeof value.recordedAt === 'string' ? value.recordedAt : '',
        note: typeof value.note === 'string' ? value.note : undefined,
      },
    });
  }
  return entries;
}

function sourcesOf(entries: EvidenceSnapshotEntry[] | null): string[] {
  if (entries === null) return [];
  const sources = entries
    .map((entry) => entry.record?.source?.trim() ?? '')
    .filter((source) => source.length > 0);
  return Array.from(new Set(sources));
}

function filesOf(details: Record<string, unknown>, projectId: string, folder: string): ExportFile[] {
  const raw = details.files;
  if (!Array.isArray(raw)) return [];
  const files: ExportFile[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== 'string') continue;
    const name = record.name;
    files.push({
      name,
      bytes: typeof record.bytes === 'number' ? record.bytes : 0,
      sha256: typeof record.sha256 === 'string' ? record.sha256 : '',
      url: `${ROUTE_PREFIX}/projects/${encodeURIComponent(projectId)}/exports/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`,
    });
  }
  return files;
}

export function versionStatusLine(version: VersionRecord, parent: VersionRecord | undefined): string {
  if (version.kind === 'exclusion' && parent !== undefined) {
    return `已重算 ${parent.id}→${version.id} · 纳入 ${parent.sampleIds.length}→${version.sampleIds.length} · 原版保留`;
  }
  return `${version.id} ${KIND_LABEL[version.kind] ?? version.kind} · 纳入 ${version.sampleIds.length}`;
}

export function deriveVersionReceipt(
  project: Project,
  version: VersionRecord,
  versions: VersionRecord[],
  runs: RunEntry[],
): VersionReceiptSummary {
  const parent = version.parentId === null ? undefined : versions.find((entry) => entry.id === version.parentId);
  const relevant = runs.filter((run) => run.projectId === project.id && run.versionId === version.id);
  const guard = relevant.find((run) => run.action === 'export.guarded');
  const attemptId =
    guard !== undefined && typeof guard.details.attemptId === 'string' ? guard.details.attemptId : null;
  const filesEvent = guard === undefined ? undefined : relevant.find((run) => {
    if (run.action !== 'export.files-written') return false;
    const runAttempt = typeof run.details.attemptId === 'string' ? run.details.attemptId : null;
    if (attemptId !== null) return runAttempt === attemptId;
    // Legacy events predate attempt ids; keep their time-based association.
    return runAttempt === null && run.at >= guard.at;
  });

  let rejection: ReceiptRejection | null = null;
  let pass: ReceiptPass | null = null;
  let guardPassedWithoutFiles = false;

  if (guard !== undefined) {
    const details = guard.details;
    const entries = snapshotOf(details);
    const checks = Array.isArray(details.checks) ? (details.checks as ExportCheck[]) : [];
    if (details.ok !== true) {
      rejection = {
        missing: Array.isArray(details.missing) ? (details.missing as ExportMissing[]) : [],
        checks,
        snapshotMissing: entries === null,
        at: guard.at,
      };
    } else if (filesEvent === undefined) {
      guardPassedWithoutFiles = true;
    } else {
      const folder = typeof filesEvent.details.folder === 'string' ? filesEvent.details.folder : '';
      if (folder.length > 0) {
        pass = {
          folder,
          files: filesOf(filesEvent.details, project.id, folder),
          checks,
          sources: sourcesOf(entries),
          snapshotMissing: entries === null,
          included: version.sampleIds.length,
          at: filesEvent.at,
        };
      } else {
        guardPassedWithoutFiles = true;
      }
    }
  }

  return {
    versionId: version.id,
    receiptId: version.receiptId,
    included: version.sampleIds.length,
    statusLine: versionStatusLine(version, parent),
    rejection,
    pass,
    guardPassedWithoutFiles,
  };
}
