/**
 * Export guard: the checks that stand between an exploratory version and a
 * formal deliverable. Pure functions so the rules can be tested without a
 * running server.
 */
import { EVIDENCE_LABELS, evidenceProblems } from '../shared/figure.js';
import type { EvidenceSnapshotEntry } from '../shared/receipt.js';
import type {
  ExportCheck,
  ExportMissing,
  Project,
  ProjectDefinitions,
  StatsReceipt,
  VersionRecord,
} from '../shared/types.js';

export interface GuardInput {
  project: Project;
  definitions: ProjectDefinitions;
  version: VersionRecord;
  receipt: StatsReceipt | undefined;
  /** SHA-256 read from the current source file at export time. */
  sourceSha256?: string;
}

export interface GuardResult {
  ok: boolean;
  checks: ExportCheck[];
  missing: ExportMissing[];
}

function ruleId(definitions: ProjectDefinitions, preferred: string): string {
  return definitions.rules.some((rule) => rule.id === preferred) ? preferred : 'version-policy';
}

/** Same members, no duplicates, order irrelevant. */
function sameExactSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const leftSet = new Set(left);
  if (leftSet.size !== right.length) return false;
  for (const value of right) if (!leftSet.has(value)) return false;
  return true;
}

export function evaluateExport(input: GuardInput): GuardResult {
  const { project, definitions, version, receipt } = input;
  const checks: ExportCheck[] = [];
  const missing: ExportMissing[] = [];
  const evidenceRule = ruleId(definitions, 'evidence-policy');

  const push = (id: string, ok: boolean, message: string, refs: string[]) => {
    checks.push({ id, ok, message, refs });
  };

  const versionSamples = version.sampleIds;
  const hasSamples = versionSamples.length > 0;
  push('version-samples', hasSamples, hasSamples ? `该版纳入 ${versionSamples.length} 个样本` : '该版没有可导出的样本', [
    ruleId(definitions, 'version-policy'),
  ]);
  if (!hasSamples) {
    missing.push({
      code: 'no-samples',
      message: '当前版本没有有效样本，无法导出。',
      ruleId: ruleId(definitions, 'version-policy'),
    });
  }

  const receiptPresent = receipt !== undefined;
  push(
    'receipt-present',
    receiptPresent,
    receiptPresent ? `统计回执 ${receipt.id}` : '该版缺少统计回执',
    [ruleId(definitions, 'recompute-on-exclusion')],
  );
  if (!receiptPresent) {
    missing.push({
      code: 'receipt-missing',
      message: '该版没有统计回执，先重新计算再导出。',
      ruleId: ruleId(definitions, 'recompute-on-exclusion'),
    });
    return { ok: false, checks, missing };
  }

  const shaOk = receipt.inputSha256 === project.dataset.sha256;
  push(
    'source-sha',
    shaOk,
    shaOk ? `原表 SHA-256 与回执一致（${receipt.inputSha256.slice(0, 12)}…）` : '回执记录的原表哈希与当前项目不一致',
    [ruleId(definitions, 'original-table')],
  );
  if (!shaOk) {
    missing.push({
      code: 'stale-receipt',
      message: '原表哈希已变化，回执不再对应当前数据表，请重新计算。',
      ruleId: ruleId(definitions, 'original-table'),
    });
  }

  // Re-hash the file that exists now. A stored history entry alone cannot prove
  // the bytes on disk are still the ones the receipt describes.
  const sourceOk = typeof input.sourceSha256 === 'string' && input.sourceSha256 === project.dataset.sha256;
  push(
    'source-file',
    sourceOk,
    sourceOk
      ? '导出前复核原表文件 SHA-256 一致'
      : typeof input.sourceSha256 === 'string'
        ? '导出前复核发现原表文件字节已变化'
        : '导出前无法读取原表文件',
    [ruleId(definitions, 'original-table')],
  );
  if (!sourceOk) {
    missing.push({
      code: 'source-changed',
      message:
        typeof input.sourceSha256 === 'string'
          ? '当前原表文件的 SHA-256 与项目记录不一致，导出已停止。'
          : '当前原表文件无法读取，导出已停止。',
      ruleId: ruleId(definitions, 'original-table'),
    });
  }

  const sameSamples = sameExactSet(receipt.sampleIds, versionSamples);
  push(
    'receipt-samples',
    sameSamples,
    sameSamples ? '回执样本清单与版本一致' : '回执的样本清单与版本不一致',
    [ruleId(definitions, 'recompute-on-exclusion')],
  );
  if (!sameSamples) {
    missing.push({
      code: 'receipt-mismatch',
      message: '回执样本清单与版本不一致，说明该版没有按当前清单重算。',
      ruleId: ruleId(definitions, 'recompute-on-exclusion'),
    });
  }

  // The exclusion list is compared as one canonical set: source order, no
  // duplicates, order of successive removals irrelevant.
  const sameExclusions = sameExactSet(receipt.excluded, version.exclude);
  push(
    'receipt-exclusions',
    sameExclusions,
    sameExclusions ? '剔除清单与回执一致' : '剔除清单与回执不一致',
    [ruleId(definitions, 'recompute-on-exclusion')],
  );
  if (!sameExclusions) {
    missing.push({
      code: 'receipt-exclusions',
      message: '剔除清单与回执不一致，请重新计算该版本。',
      ruleId: ruleId(definitions, 'recompute-on-exclusion'),
    });
  }

  const validIds = new Set(receipt.samples.map((sample) => sample.sampleId));
  const unknown = versionSamples.filter((sampleId) => !validIds.has(sampleId));
  push(
    'samples-known',
    unknown.length === 0,
    unknown.length === 0 ? '有效样本都来自该项目的原表' : `有 ${unknown.length} 个样本不在原表中`,
    [ruleId(definitions, 'version-policy')],
  );
  for (const sampleId of unknown) {
    missing.push({
      code: 'unknown-sample',
      sampleId,
      message: `样本 ${sampleId} 不在该项目的有效记录中。`,
      ruleId: ruleId(definitions, 'version-policy'),
    });
  }

  const evidence = new Map(project.evidence.map((record) => [record.sampleId, record]));
  let evidenceOk = true;
  for (const sampleId of version.exclude) {
    const record = evidence.get(sampleId);
    const problems = evidenceProblems(record, project.requirements);
    if (problems.length === 0) continue;
    evidenceOk = false;
    // One concise message per sample, with Chinese field names, instead of one
    // row per missing field on screen.
    const missingFields: string[] = [];
    if (record === undefined) {
      missingFields.push('没有证据记录');
    } else {
      for (const field of project.requirements.evidenceFields) {
        const value = record[field as keyof typeof record];
        if (typeof value !== 'string' || value.trim().length < project.requirements.minEvidenceChars) {
          missingFields.push(EVIDENCE_LABELS[field] ?? field);
        }
      }
      if (record.status !== 'documented') missingFields.push('记录状态');
    }
    missing.push({
      code: 'missing-evidence',
      sampleId,
      field: missingFields.join('、'),
      message:
        missingFields.length > 0
          ? `${sampleId} 缺少设备故障记录：${missingFields.join('、')}`
          : `${sampleId} 缺少设备故障记录`,
      ruleId: evidenceRule,
    });
  }
  push(
    'exclusion-evidence',
    evidenceOk,
    evidenceOk
      ? version.exclude.length === 0
        ? '该版没有剔除样本，无需剔除证据'
        : `被剔除的 ${version.exclude.length} 个样本都具备项目要求的证据`
      : '被剔除样本缺少项目要求的设备故障证据',
    [evidenceRule],
  );

  const figureOk =
    version.figure.schemaVersion === 1 &&
    Array.isArray(version.exclude) &&
    Object.keys(version.figure.markers).every((group) => project.groupOrder.includes(group));
  push(
    'figure-state',
    figureOk,
    figureOk ? '绘图状态可序列化' : '绘图状态与项目分组不一致',
    [ruleId(definitions, 'script-policy')],
  );
  if (!figureOk) {
    missing.push({
      code: 'bad-figure',
      message: '绘图状态与项目分组不一致，无法导出。',
      ruleId: ruleId(definitions, 'script-policy'),
    });
  }

  return { ok: missing.length === 0, checks, missing };
}

export function missingSummary(missing: ExportMissing[]): string {
  const unique = new Set(missing.map((item) => item.message));
  return Array.from(unique).slice(0, 4).join('；');
}

/**
 * Freeze the evidence used for this exclusion set at export time. Later edits
 * to project evidence must not rewrite what an old export was checked against.
 */
export function evidenceSnapshot(project: Project, exclude: string[]): EvidenceSnapshotEntry[] {
  return exclude.map((sampleId) => {
    const record = project.evidence.find((entry) => entry.sampleId === sampleId);
    return { sampleId, record: record === undefined ? null : { ...record } };
  });
}
