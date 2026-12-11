/** Shared data contracts for the Host half, the browser half and the tests. */

export type MarkerShape = 'circle' | 'triangle-open' | 'square' | 'diamond';

export interface ColumnMapping {
  sampleId: string;
  group: string;
  value: string;
}

export interface DatasetInfo {
  /** Display name of the imported file. */
  name: string;
  /** Path relative to the project directory; the original bytes are never rewritten. */
  storedPath: string;
  sha256: string;
  bytes: number;
  importedAt: string;
  columns: string[];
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

export interface RuleDefinition {
  id: string;
  label: string;
  value: string;
  note: string;
}

export interface HookDefinition {
  id: string;
  label: string;
  when: string;
  effect: string;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  mapping: ColumnMapping;
  groupOrder: string[];
  groupColors: Record<string, string>;
  primaryPair: [string, string] | null;
  requirements: ProjectRequirements;
  evidence: EvidenceRecord[];
  dataset: DatasetInfo;
  definitions: { agents: string; rules: string };
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  datasetName: string;
  sha256: string;
  groups: string[];
  samples: number;
  updatedAt: string;
}

export interface ProjectDefinitions {
  agentsMd: string;
  rules: RuleDefinition[];
  hooks: HookDefinition[];
  sources: { agents: string; definitions: string };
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

export type VersionKind = 'base' | 'appearance' | 'exclusion' | 'script';

export interface VersionModelInfo {
  model: string;
  promptVersion: string;
  summary: string;
}

export interface VersionRecord {
  archive?: {
    sha256: string;
    rendererVersion: string;
    view: Pick<Project, 'name' | 'groupOrder' | 'groupColors'>;
  };
  schemaVersion: 1;
  id: string;
  projectId: string;
  parentId: string | null;
  kind: VersionKind;
  title: string;
  note: string;
  createdAt: string;
  figure: FigureSpec;
  exclude: string[];
  receiptId: string;
  sampleIds: string[];
  scriptText: string;
  scriptSource: 'manual' | 'model';
  model: VersionModelInfo | null;
}

export interface RunEntry {
  id: string;
  at: string;
  projectId: string;
  action: string;
  label: string;
  hookId: string;
  versionId: string | null;
  details: Record<string, unknown>;
  rules: Record<string, string>;
  definition: { agents: string; rules: string; hookId: string };
}

export interface ExportCheck {
  id: string;
  ok: boolean;
  message: string;
  refs: string[];
}

export interface ExportMissing {
  code: string;
  sampleId?: string;
  field?: string;
  message: string;
  ruleId: string;
}

export interface ExportFile {
  name: string;
  bytes: number;
  sha256: string;
  url: string;
}

export interface ExportResult {
  ok: boolean;
  folder: string;
  versionId: string;
  files: ExportFile[];
  manifest: Record<string, unknown>;
}

export interface ScriptPreview {
  ok: boolean;
  code?: string;
  message?: string;
  summary?: string;
  script?: Record<string, unknown>;
  figure?: FigureSpec;
  diff?: DiffLine[];
  model?: { name: string; promptVersion: string; promptChars: number };
  raw?: string;
  errors?: string[];
}

export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  text: string;
  left: number | null;
  right: number | null;
}

export interface ModelStatus {
  available: boolean;
  model: string;
  hint: string;
}

export interface ProjectBundle {
  project: Project;
  definitions: ProjectDefinitions;
  data: {
    samples: SampleRow[];
    invalid: InvalidRecord[];
    groups: string[];
    header: string[];
    effective: { samples: number; excluded: number; invalid: number };
  };
  versions: VersionRecord[];
  runs: RunEntry[];
  /** This version's own export/recompute events, independent of the recent-log cap. */
  receiptRuns: RunEntry[];
  changeRuns: RunEntry[];
  parentPrimary: PrimaryComparison | null;
  current: { version: VersionRecord; receipt: StatsReceipt } | null;
  model: ModelStatus;
}

export interface CompareBundle {
  left: { version: VersionRecord; receipt: StatsReceipt };
  right: { version: VersionRecord; receipt: StatsReceipt };
}

export type SelectedObject =
  | { kind: 'sample'; sampleId: string; group: string }
  | { kind: 'group'; group: string }
  | { kind: 'none' };

export interface InstructionRequest {
  instruction: string;
  selected: SelectedObject;
  parentVersionId: string;
}
