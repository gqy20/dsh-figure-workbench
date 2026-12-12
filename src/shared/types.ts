/** Shared data contracts for the Host half, the browser half and the tests. */

export type MarkerShape = 'circle' | 'triangle-open' | 'square' | 'diamond';

export interface ColumnMapping {
  sampleId: string;
  group: string;
  value: string;
}

export type EvidenceStatus = 'documented' | 'missing' | 'not-required';

export interface EvidenceRecord {
  sampleId: string;
  status: EvidenceStatus;
  device: string;
  failure: string;
  source: string;
  recordedAt: string;
  note?: string;
}

export interface ProjectRequirements {
  /** `strict` means every formally excluded sample needs a documented record. */
  guard: 'strict';
  evidenceFields: string[];
  minEvidenceChars: number;
}

export interface SampleRow {
  sampleId: string;
  group: string;
  value: number;
  row: number;
  excluded: boolean;
}

export interface InvalidRecord {
  row: number;
  sampleId: string;
  reason: string;
}

export interface GroupStats {
  n: number;
  mean: number | null;
  sd: number | null;
  min: number | null;
  max: number | null;
  constant: boolean;
}

export interface PairStats {
  n1: number;
  n2: number;
  t: number | null;
  df: number | null;
  p: number | null;
  stars: string;
  reason: string | null;
  degenerate: string | null;
  test: string;
  note?: string;
}

export interface PrimaryComparison extends PairStats {
  key: string;
}

/** What the stdlib Python script returns; the Host stores it as a receipt. */
export interface StatsRuntime { python: string; implementation: string; platform: string; sourceSha256: string }

export interface PythonReport {
  runtime?: StatsRuntime;
  ok: boolean;
  schemaVersion: number;
  scriptVersion: string;
  generatedAt: string;
  input: { name: string; path: string; sha256: string; bytes: number; header: string[] };
  mapping: ColumnMapping;
  groupOrder: string[];
  groups: Record<string, GroupStats>;
  pairs: Record<string, PairStats>;
  primary: PrimaryComparison | null;
  samples: SampleRow[];
  excluded: Array<{ sampleId: string; group: string; value: number; row: number }>;
  dropped: string[];
  missingExclusions: string[];
  invalid: InvalidRecord[];
  invalidReasons: Record<string, string>;
  degenerate: Array<Record<string, unknown> & { pair: string }>;
  effective: { samples: number; groups: number; excluded: number; invalid: number };
  error?: { code: string; message: string; details?: Record<string, unknown> };
}

export interface StatsReceipt {
  request?: { mapping: ColumnMapping; groups: string[]; primaryPair: [string, string] | null; exclude: string[] };
  runtime?: StatsRuntime;
  id: string;
  projectId: string;
  createdAt: string;
  inputName: string;
  inputSha256: string;
  scriptVersion: string;
  /** The exact effective sample order used for the figure and the tests. */
  sampleIds: string[];
  excluded: string[];
  groupOrder: string[];
  groupStats: Record<string, GroupStats>;
  pairs: Record<string, PairStats>;
  primary: PrimaryComparison | null;
  invalid: InvalidRecord[];
  effective: PythonReport['effective'];
  /** Every valid row of the source table, with the flags used for this receipt. */
  samples: SampleRow[];
  /** The absolute path the Python process read, kept for the audit trail. */
  inputPath: string;
}

export interface MarginalSpec {
  side: 'right';
  bins: number;
  show: 'count' | 'density';
}

export interface FigureSpec {
  schemaVersion: 1;
  markers: Record<string, MarkerShape>;
  labels: Record<string, { dx: number; dy: number }>;
  annotations: Record<string, string>;
  /** Analysis exclusions are stored here; every save recomputes or reuses a matching receipt. */
  exclude: string[];
  marginals: MarginalSpec | null;
}

export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  text: string;
  left: number | null;
  right: number | null;
}
