/** Browser-side API client. Every call is scoped by the project id in the path. */
import type {
  CompareBundle,
  EvidenceRecord,
  ExportCheck,
  ExportFile,
  ExportMissing,
  FigureSpec,
  ModelStatus,
  ProjectBundle,
  ProjectDefinitions,
  Project,
  ProjectSummary,
  RunEntry,
  ScriptPreview,
  SelectedObject,
} from '../shared/types.js';

export const PREFIX = '/dsh-figure-workbench';

export class ApiError extends Error {
  readonly payload: Record<string, unknown>;
  readonly status: number;

  constructor(message: string, status: number, payload: Record<string, unknown>) {
    super(message);
    this.payload = payload;
    this.status = status;
  }
}

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${PREFIX}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new ApiError(`宿主连接失败：${error instanceof Error ? error.message : String(error)}`, 0, {
      ok: false,
      code: 'network',
    });
  }
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = { ok: false, code: 'bad-response', message: '宿主返回了非 JSON 响应' };
  }
  if (!response.ok || payload.ok === false) {
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : `请求失败（${response.status}）`;
    const error = new ApiError(message, response.status, payload);
    throw error;
  }
  return payload as T;
}

export interface StateResponse {
  ok: true;
  projects: ProjectSummary[];
  lastProjectId: string | null;
  model: ModelStatus;
}

export type BundleResponse = { ok: true } & ProjectBundle;

export interface ExcludeResponse extends BundleResponse {
  compare: CompareBundle;
}

export interface SaveVersionResponse extends BundleResponse {
  version: import('../shared/types.js').VersionRecord;
}

export interface ExportResponse {
  ok: true;
  folder: string;
  versionId: string;
  files: ExportFile[];
  manifest: Record<string, unknown>;
  checks: ExportCheck[];
  runs: RunEntry[];
  receiptRuns: RunEntry[];
}

export interface ExportBlocked {
  ok: false;
  message: string;
  missing: ExportMissing[];
  checks: ExportCheck[];
  runs: RunEntry[];
  receiptRuns: RunEntry[];
}

export interface InspectionSample {
  sampleId: string;
  group: string;
  value: number;
}

export interface Inspection {
  ok: boolean;
  code?: string;
  message?: string;
  header?: string[];
  mapping?: Project['mapping'];
  groups?: string[];
  samples?: InspectionSample[];
  invalid?: { row: number; sampleId: string; reason: string }[];
  effective?: { samples: number; groups: number; excluded: number; invalid: number };
}

export function getState(): Promise<StateResponse> {
  return request<StateResponse>('/state', 'GET');
}

export function inspectImport(csvText: string, mapping?: Project['mapping']): Promise<Inspection> {
  return request<Inspection>('/import/inspect', 'POST', { csvText, mapping });
}

export interface CreateProjectRequest {
  name: string;
  description: string;
  fileName: string;
  csvText: string;
  mapping: Project['mapping'];
  groupOrder: string[];
  groupColors: Record<string, string>;
  primaryPair: [string, string] | null;
  evidence: EvidenceRecord[];
  evidenceFields: string[];
  agentsMd: string;
}

export function createProject(body: CreateProjectRequest): Promise<BundleResponse> {
  return request<BundleResponse>('/projects', 'POST', body);
}

export function getProject(projectId: string): Promise<BundleResponse> {
  return request<BundleResponse>(`/projects/${encodeURIComponent(projectId)}`, 'GET');
}

export function activateProject(projectId: string): Promise<BundleResponse> {
  return request<BundleResponse>(`/projects/${encodeURIComponent(projectId)}/activate`, 'POST');
}

export function updateConfig(projectId: string, patch: Record<string, unknown>): Promise<BundleResponse> {
  return request<BundleResponse>(`/projects/${encodeURIComponent(projectId)}/config`, 'PATCH', patch);
}

export function excludeSample(projectId: string, versionId: string, sampleId: string): Promise<ExcludeResponse> {
  return request<ExcludeResponse>(`/projects/${encodeURIComponent(projectId)}/exclude`, 'POST', {
    versionId,
    sampleId,
  });
}

export function saveFigure(
  projectId: string,
  body: { parentId: string | null; figure: FigureSpec; title?: string; note?: string },
): Promise<SaveVersionResponse> {
  return request<SaveVersionResponse>(`/projects/${encodeURIComponent(projectId)}/versions`, 'POST', body);
}

export function activateVersion(projectId: string, versionId: string): Promise<BundleResponse> {
  return request<BundleResponse>(
    `/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(versionId)}/activate`,
    'POST',
  );
}

export interface PreviewResponse {
  ok: boolean;
  code?: string;
  message?: string;
  summary?: string;
  script?: Record<string, unknown>;
  figure?: FigureSpec;
  diff?: import('../shared/types.js').DiffLine[];
  model?: { name: string; promptVersion: string; promptChars: number };
  raw?: string;
  errors?: string[];
}

export function previewScript(
  projectId: string,
  body: { parentVersionId: string; instruction: string; selected: SelectedObject },
): Promise<PreviewResponse> {
  return request<PreviewResponse>(`/projects/${encodeURIComponent(projectId)}/script/preview`, 'POST', body);
}

export function keepScript(
  projectId: string,
  body: { parentVersionId: string; script: Record<string, unknown>; summary: string; model?: unknown },
): Promise<BundleResponse> {
  return request<BundleResponse>(`/projects/${encodeURIComponent(projectId)}/script/keep`, 'POST', body);
}

export function exportVersion(projectId: string, versionId: string): Promise<ExportResponse> {
  return request<ExportResponse>(`/projects/${encodeURIComponent(projectId)}/export`, 'POST', { versionId });
}

export function getRuns(projectId: string): Promise<{ ok: true; runs: RunEntry[] }> {
  return request<{ ok: true; runs: RunEntry[] }>(`/projects/${encodeURIComponent(projectId)}/runs`, 'GET');
}

export function getDefinitions(projectId: string): Promise<{ ok: true; definitions: ProjectDefinitions }> {
  return request<{ ok: true; definitions: ProjectDefinitions }>(
    `/projects/${encodeURIComponent(projectId)}/definitions`,
    'GET',
  );
}

export interface SourceText {
  archived?: boolean;
  ok: true;
  kind: 'figure' | 'stats' | 'plot';
  path: string;
  language: string;
  text: string;
}

/** Fixed allow-list on the Host; never takes a caller-provided path. */
export function getSource(projectId: string, kind: 'figure' | 'stats'): Promise<SourceText> {
  return request<SourceText>(`/projects/${encodeURIComponent(projectId)}/source/${kind}`, 'GET');
}

export function getVersionSource(projectId: string, versionId: string, kind: 'plot' | 'figure' | 'stats'): Promise<SourceText> {
  const name = { plot: 'plot.py', figure: 'figure.ts', stats: 'figure_stats.py' }[kind];
  return request<SourceText>(`/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(versionId)}/${name}`, 'GET');
}

export type { ScriptPreview };
