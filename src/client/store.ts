/**
 * Module-level workspace store. Keeping the draft outside React means switching
 * sidebar panels does not discard an unsaved appearance preview.
 */
import * as React from 'react';
import * as api from './api';
import { emptyFigure, figureDomain, mergeDomains, normalizeFigure } from '../shared/figure';
import type {
  CompareBundle,
  DiffLine,
  FigureSpec,
  MarkerShape,
  ModelStatus,
  ProjectBundle,
  ProjectSummary,
  RunEntry,
  SelectedObject,
  StatsReceipt,
  VersionRecord,
} from '../shared/types';

export type Tab = 'instructions' | 'versions' | 'process';
export type SettingsTab = 'project' | 'agents' | 'rules' | 'hooks';

export interface Message {
  kind: 'info' | 'error' | 'success';
  text: string;
  details?: string[];
}

export interface ScriptPreviewState {
  parentVersionId: string;
  parentLabel: string;
  figure: FigureSpec;
  script: Record<string, unknown>;
  diff: DiffLine[];
  summary: string;
  model: { name: string; promptVersion: string; promptChars: number } | null;
  raw: string | null;
}

export interface WorkbenchState {
  phase: 'booting' | 'ready' | 'error';
  bootError: string | null;
  projects: ProjectSummary[];
  projectId: string;
  bundle: ProjectBundle | null;
  draft: FigureSpec | null;
  selected: SelectedObject;
  compare: CompareBundle | null;
  preview: ScriptPreviewState | null;
  message: Message | null;
  busy: string | null;
  tab: Tab;
  settings: { open: boolean; tab: SettingsTab; hook: string | null };
  importOpen: boolean;
  model: ModelStatus | null;
}

const initialState: WorkbenchState = {
  phase: 'booting',
  bootError: null,
  projects: [],
  projectId: '',
  bundle: null,
  draft: null,
  selected: { kind: 'none' },
  compare: null,
  preview: null,
  message: null,
  busy: null,
  tab: 'instructions',
  settings: { open: false, tab: 'project', hook: null },
  importOpen: false,
  model: null,
};

let state: WorkbenchState = initialState;
const listeners = new Set<() => void>();

function publish(next: WorkbenchState): void {
  state = next;
  for (const listener of listeners) listener();
}

function patch(update: Partial<WorkbenchState>): void {
  publish({ ...state, ...update });
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function snapshot(): WorkbenchState {
  return state;
}

export function useWorkbench(): WorkbenchState {
  return React.useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function currentVersion(): VersionRecord | null {
  return state.bundle?.current?.version ?? null;
}

export function isDirty(): boolean {
  const version = currentVersion();
  if (version === null || state.draft === null) return false;
  return JSON.stringify(state.draft) !== JSON.stringify(version.figure);
}

function figureOf(bundle: ProjectBundle): FigureSpec {
  const groups = bundle.project.groupOrder;
  if (bundle.current === null) return emptyFigure(groups);
  return normalizeFigure(bundle.current.version.figure, groups);
}

function selectFor(bundle: ProjectBundle, figure: FigureSpec): SelectedObject {
  const keep = state.selected;
  if (bundle.project.id !== state.projectId) return { kind: 'none' };
  if (keep.kind === 'group' && bundle.project.groupOrder.includes(keep.group)) return keep;
  if (keep.kind === 'sample' && !figure.exclude.includes(keep.sampleId) &&
    bundle.current?.receipt.samples.some(row => row.sampleId === keep.sampleId && row.group === keep.group && !row.excluded)) return keep;
  return { kind: 'none' };
}

// Keep an unsaved preview attached to its project and base version while navigating.
const projectDrafts = new Map<string, { versionId: string; figure: FigureSpec }>();
function applyBundle(bundle: ProjectBundle, extra: Partial<WorkbenchState> = {}): void {
  const switching = bundle.project.id !== state.projectId;
  const previous = currentVersion();
  if (switching && previous && state.draft && isDirty()) {
    projectDrafts.set(state.projectId, { versionId: previous.id, figure: state.draft });
  }
  const cached = switching ? projectDrafts.get(bundle.project.id) : undefined;
  const restored = cached && cached.versionId === bundle.current?.version.id ? cached.figure : undefined;
  if (switching) projectDrafts.delete(bundle.project.id);
  const draft = restored ?? figureOf(bundle);
  publish({
    ...state,
    phase: 'ready',
    bootError: null,
    projects: state.projects,
    projectId: bundle.project.id,
    bundle,
    draft,
    selected: selectFor(bundle, draft),
    compare: null,
    preview: null,
    busy: null,
    model: bundle.model,
    message: restored ? {kind:'info', text:'已恢复此项目的未保存预览。'} : null,
    ...extra,
  });
}

function fail(error: unknown): void {
  if (error instanceof api.ApiError) {
    const payload = error.payload;
    const details: string[] = [];
    if (Array.isArray(payload.errors)) details.push(...payload.errors.map(String));
    if (Array.isArray(payload.missing)) {
      for (const item of payload.missing as Array<Record<string, unknown>>) {
        if (typeof item.message === 'string') details.push(item.message);
      }
    }
    patch({ busy: null, message: { kind: 'error', text: error.message, details } });
    return;
  }
  patch({
    busy: null,
    message: { kind: 'error', text: error instanceof Error ? error.message : String(error) },
  });
}

export async function bootstrap(): Promise<void> {
  if (state.phase === 'booting' && state.busy !== null) return;
  patch({ phase: state.phase === 'ready' ? state.phase : 'booting', bootError: null, busy: 'boot' });
  try {
    const result = await api.getState();
    const projects = result.projects;
    const preferred =
      state.projectId.length > 0 && projects.some((project) => project.id === state.projectId)
        ? state.projectId
        : result.lastProjectId !== null && projects.some((project) => project.id === result.lastProjectId)
          ? result.lastProjectId
          : projects[0]?.id ?? '';
    patch({ projects, model: result.model });
    if (preferred.length === 0) {
      publish({ ...state, phase: 'ready', projects, busy: null, projectId: '', bundle: null, draft: null });
      return;
    }
    const bundle = await api.getProject(preferred);
    applyBundle(bundle, { busy: null });
  } catch (error) {
    patch({
      phase: state.bundle === null ? 'error' : 'ready',
      bootError: error instanceof Error ? error.message : String(error),
      busy: null,
      message: { kind: 'error', text: error instanceof Error ? error.message : String(error) },
    });
  }
}

export async function selectProject(projectId: string): Promise<void> {
  if (state.busy !== null || (projectId === state.projectId && state.bundle !== null)) return;
  patch({ busy: 'project', selected: { kind: 'none' }, compare: null, preview: null });
  try {
    const bundle = await api.activateProject(projectId);
    applyBundle(bundle);
  } catch (error) {
    fail(error);
  }
}

export async function refresh(): Promise<void> {
  if (state.projectId.length === 0) return;
  try {
    const bundle = await api.getProject(state.projectId);
    const dirty = isDirty();
    applyBundle(bundle, dirty && state.draft !== null ? { draft: state.draft } : {});
  } catch (error) {
    fail(error);
  }
}

export function setSelected(selected: SelectedObject): void {
  patch({ selected });
}

export function selectSample(sampleId: string, group: string): void {
  patch({ tab: 'instructions', selected: { kind: 'sample', sampleId, group } });
}

export function selectGroup(group: string): void {
  patch({ tab: 'instructions', selected: { kind: 'group', group } });
}

export function clearSelection(): void {
  patch({ selected: { kind: 'none' } });
}

function ensureDraft(): FigureSpec | null {
  return state.draft;
}

function commitDraft(next: FigureSpec): void {
  patch({ draft: next });
}

export function setMarker(scope: string | 'all', shape: MarkerShape): void {
  const draft = ensureDraft();
  if (draft === null || state.bundle === null) return;
  const groups = scope === 'all' ? state.bundle.project.groupOrder : [scope];
  const markers = { ...draft.markers };
  for (const group of groups) markers[group] = shape;
  commitDraft({ ...draft, markers });
}

export function annotate(sampleId?: string): void {
  const draft = ensureDraft();
  if (draft === null || state.bundle === null) return;
  const target =
    sampleId ?? (state.selected.kind === 'sample' ? state.selected.sampleId : undefined);
  if (target === undefined) return;
  const labels = { ...draft.labels, [target]: draft.labels[target] ?? { dx: 12, dy: -16 } };
  commitDraft({ ...draft, labels, annotations: { ...draft.annotations, [target]: target } });
}

export function removeAnnotation(sampleId: string): void {
  const draft = ensureDraft();
  if (draft === null) return;
  const annotations = { ...draft.annotations };
  delete annotations[sampleId];
  const labels = { ...draft.labels };
  delete labels[sampleId];
  commitDraft({ ...draft, annotations, labels });
}

export function setLabelOffset(sampleId: string, dx: number, dy: number): void {
  const draft = ensureDraft();
  if (draft === null || draft.annotations[sampleId] === undefined) return;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));
  commitDraft({
    ...draft,
    labels: { ...draft.labels, [sampleId]: { dx: clamp(dx, -240, 240), dy: clamp(dy, -200, 200) } },
  });
}

export function resetDraft(): void {
  const version = currentVersion();
  if (version === null || state.bundle === null) return;
  commitDraft(normalizeFigure(version.figure, state.bundle.project.groupOrder));
  patch({ compare: null, message: { kind: 'info', text: '预览已复位到当前版本。' } });
}

export async function saveVersion(): Promise<void> {
  const draft = state.draft;
  const version = currentVersion();
  const bundle = state.bundle;
  if (draft === null || bundle === null) return;
  if (version !== null && JSON.stringify(draft) === JSON.stringify(version.figure)) {
    patch({ message: { kind: 'info', text: '当前预览与已保存版本一致，没有新增版本。' } });
    return;
  }
  patch({ busy: 'save' });
  try {
    const result = await api.saveFigure(bundle.project.id, {
      parentId: version?.id ?? null,
      figure: draft,
      note: '外观修改合并为一个版本。',
    });
    applyBundle(result, {
      message: { kind: 'success', text: `已保存 ${result.version.id}，只新增这一个版本。` },
    });
  } catch (error) {
    fail(error);
  }
}

export async function excludeSample(sampleId: string): Promise<void> {
  const bundle = state.bundle;
  const version = currentVersion();
  if (bundle === null || version === null) return;
  patch({ busy: 'exclude' });
  try {
    const result = await api.excludeSample(bundle.project.id, version.id, sampleId);
    const draft = normalizeFigure(result.compare.right.version.figure, bundle.project.groupOrder);
    publish({
      ...state,
      phase: 'ready',
      bundle: result,
      projectId: result.project.id,
      draft,
      projects: state.projects,
      selected: { kind: 'sample', sampleId, group: bundle.data.samples.find((sample) => sample.sampleId === sampleId)?.group ?? '' },
      compare: result.compare,
      busy: null,
      message: null,
    });
  } catch (error) {
    fail(error);
  }
}

export async function openVersion(versionId: string): Promise<void> {
  const bundle = state.bundle;
  if (bundle === null) return;
  patch({ busy: 'version' });
  try {
    const result = await api.activateVersion(bundle.project.id, versionId);
    applyBundle(result);
  } catch (error) {
    fail(error);
  }
}

export async function previewScript(instruction: string): Promise<void> {
  const bundle = state.bundle;
  const version = currentVersion();
  const text = instruction.trim();
  if (bundle === null || version === null || text.length === 0) return;
  patch({ busy: 'script' });
  try {
    const result = await api.previewScript(bundle.project.id, {
      parentVersionId: version.id,
      instruction: text,
      selected: state.selected,
    });
    if (!result.ok || result.figure === undefined || result.diff === undefined) {
      patch({
        busy: null,
        message: {
          kind: 'error',
          text: result.message ?? '模型没有返回可用的声明式脚本。',
          details: result.errors ?? (result.raw !== undefined ? [result.raw] : []),
        },
      });
      return;
    }
    publish({
      ...state,
      busy: null,
      preview: {
        parentVersionId: version.id,
        parentLabel: version.id,
        figure: result.figure,
        script: result.script ?? {},
        diff: result.diff,
        summary: result.summary ?? '',
        model: result.model ?? null,
        raw: result.raw ?? null,
      },
      message: { kind: 'info', text: '脚本预览已生成，先看图和差异，再决定保留或放弃。' },
    });
  } catch (error) {
    fail(error);
  }
}

export async function keepScript(): Promise<void> {
  const preview = state.preview;
  const bundle = state.bundle;
  if (preview === null || bundle === null) return;
  patch({ busy: 'keep' });
  try {
    const result = await api.keepScript(bundle.project.id, {
      parentVersionId: preview.parentVersionId,
      script: preview.script,
      summary: preview.summary,
      model: preview.model,
    });
    applyBundle(result, {
      preview: null,
      message: { kind: 'success', text: '脚本版本已保留，原分支仍在版本历史中。' },
    });
  } catch (error) {
    fail(error);
  }
}

export function discardScript(): void {
  patch({ preview: null, message: { kind: 'info', text: '已放弃脚本修改，回到原版。' } });
}

export async function exportCurrent(): Promise<void> {
  const bundle = state.bundle;
  const version = currentVersion();
  if (bundle === null || version === null) return;
  const requestProjectId = bundle.project.id;
  const requestVersionId = version.id;
  const mergeExportEvents = (runs: RunEntry[] | undefined, receiptRuns: RunEntry[] | undefined): void => {
    const current = state.bundle;
    const stillSame =
      state.projectId === requestProjectId &&
      current !== null &&
      current.project.id === requestProjectId &&
      currentVersion()?.id === requestVersionId;
    if (!stillSame || current === null) {
      patch({ busy: state.busy === 'export' ? null : state.busy });
      return;
    }
    patch({
      busy: state.busy === 'export' ? null : state.busy,
      message: null,
      bundle: {
        ...current,
        runs: runs ?? current.runs,
        receiptRuns: receiptRuns ?? current.receiptRuns,
      },
    });
  };
  patch({ busy: 'export' });
  try {
    const result = await api.exportVersion(bundle.project.id, version.id);
    // The strip is derived from the persisted run log, so refresh those entries
    // only if the user is still on the same project and version.
    mergeExportEvents(result.runs, result.receiptRuns);
  } catch (error) {
    if (error instanceof api.ApiError && error.status === 409) {
      const payload = error.payload;
      mergeExportEvents(
        Array.isArray(payload.runs) ? (payload.runs as RunEntry[]) : undefined,
        Array.isArray(payload.receiptRuns) ? (payload.receiptRuns as RunEntry[]) : undefined,
      );
      return;
    }
    fail(error);
  }
}

export function setTab(tab: Tab): void {
  patch({ tab });
}

export function closeCompare(): void {
  patch({ compare: null });
}

export function openSettings(tab: SettingsTab = 'project', hook: string | null = null): void {
  patch({ settings: { open: true, tab, hook }, message: null });
}

export function closeSettings(): void {
  patch({ settings: { ...state.settings, open: false } });
}

export function setSettingsTab(tab: SettingsTab): void {
  patch({ settings: { ...state.settings, tab } });
}

export function setImportOpen(open: boolean): void {
  patch({ importOpen: open });
}

export function dismissMessage(): void {
  patch({ message: null });
}

export async function saveConfig(patchBody: Record<string, unknown>): Promise<void> {
  const bundle = state.bundle;
  if (bundle === null) return;
  patch({ busy: 'config' });
  try {
    const result = await api.updateConfig(bundle.project.id, patchBody);
    applyBundle(result, { message: { kind: 'success', text: '项目配置已保存。' } });
  } catch (error) {
    fail(error);
  }
}

export async function importProject(
  request: api.CreateProjectRequest,
): Promise<void> {
  patch({ busy: 'import' });
  try {
    const result = await api.createProject(request);
    const stateResult = await api.getState();
    applyBundle(result, {
      projects: stateResult.projects,
      importOpen: false,
      message: { kind: 'success', text: `已导入 ${result.project.name}。` },
    });
  } catch (error) {
    fail(error);
  }
}

export function findReceipt(): StatsReceipt | null {
  return state.bundle?.current?.receipt ?? null;
}

/** Conventional, deterministic instructions; everything else goes to the model. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findExplicitSample(text: string, sampleIds: string[]): string | undefined {
  // Longest first, and require an identifier boundary so S100 never matches S1.
  for (const sampleId of [...sampleIds].sort((left, right) => right.length - left.length)) {
    const pattern = new RegExp(`(^|[^A-Za-z0-9_-])${escapeRegExp(sampleId)}(?![A-Za-z0-9_-])`);
    if (pattern.test(text)) return sampleId;
  }
  return undefined;
}

function findExplicitGroup(text: string, groupOrder: string[]): string | undefined {
  for (const group of [...groupOrder].sort((left, right) => right.length - left.length)) {
    const pattern = new RegExp(`(^|[^A-Za-z0-9_-])${escapeRegExp(group)}(?![A-Za-z0-9_-])`);
    if (pattern.test(text)) return group;
  }
  return undefined;
}

export function tryConventionalInstruction(text: string): boolean {
  const bundle = state.bundle;
  const draft = state.draft;
  if (bundle === null || draft === null) return false;
  const sampleIds = bundle.data.samples.map((sample) => sample.sampleId);
  const groupOrder = bundle.project.groupOrder;
  const selectedSample = state.selected.kind === 'sample' ? state.selected.sampleId : undefined;
  const selectedGroup = state.selected.kind === 'group' ? state.selected.group : undefined;
  const explicitSample = findExplicitSample(text, sampleIds);
  const targetSample = explicitSample ?? selectedSample;
  const explicitGroup = findExplicitGroup(text, groupOrder);
  const sampleGroup = bundle.data.samples.find((sample) => sample.sampleId === targetSample)?.group;
  const targetGroup = explicitGroup ?? (explicitSample !== undefined ? sampleGroup : undefined) ?? selectedGroup;

  if (/(重置|复位|还原|清除预览|reset|revert)/i.test(text) && !/标注|标签|label/i.test(text)) {
    resetDraft();
    return true;
  }

  // Appearance-only label removal must run before any exclusion verb: "移除
  // S03 标签" and "去掉它的标注" only change the label.
  const labelRemoval =
    /(去掉|移除|删除|清除|remove|unlabel).{0,6}(标注|标签|label)/i.test(text) ||
    /(标注|标签|label).{0,6}(去掉|移除|删除|清除|remove)/i.test(text);
  if (labelRemoval && targetSample !== undefined) {
    removeAnnotation(targetSample);
    patch({
      selected: { kind: 'sample', sampleId: targetSample, group: bundle.data.samples.find((sample) => sample.sampleId === targetSample)?.group ?? '' },
      message: { kind: 'success', text: `已移除 ${targetSample} 的标注（只改外观）。` },
    });
    return true;
  }

  const exclusion = /(排除|剔除|去掉|删除|移除|exclude|remove)/i.test(text);
  if (exclusion && targetSample !== undefined) {
    void excludeSample(targetSample);
    return true;
  }

  const shape: MarkerShape | null = /(空心三角|三角|triangle)/i.test(text)
    ? 'triangle-open'
    : /(方形|方块|square)/i.test(text)
      ? 'square'
      : /(菱形|diamond)/i.test(text)
        ? 'diamond'
        : /(圆点|圆形|圆圈|circle)/i.test(text)
          ? 'circle'
          : null;
  if (shape !== null) {
    if (targetGroup !== undefined) {
      setMarker(targetGroup, shape);
      patch({
        selected: { kind: 'group', group: targetGroup },
        message: { kind: 'success', text: `${targetGroup} 组点形已改为 ${shape}（未保存）。` },
      });
      return true;
    }
    if (/(每组|全部|所有|all groups|every group)/i.test(text)) {
      setMarker('all', shape);
      patch({ message: { kind: 'success', text: '全部分组点形已修改（未保存）。' } });
      return true;
    }
    patch({ message: { kind: 'info', text: '先点图例或样本选择分组，或用点形控件。' } });
    return true;
  }

  if (targetSample !== undefined && /(标注|标出|标签|label|annotate)/i.test(text)) {
    annotate(targetSample);
    patch({
      selected: { kind: 'sample', sampleId: targetSample, group: bundle.data.samples.find((sample) => sample.sampleId === targetSample)?.group ?? '' },
      message: { kind: 'success', text: `${targetSample} 已加标注（未保存），可拖动或按 Alt + 方向键。` },
    });
    return true;
  }

  return false;
}

export function sharedCompareDomain(compare: CompareBundle): { min: number; max: number } {
  return mergeDomains([
    figureDomain(compare.left.receipt.samples, compare.left.version.exclude),
    figureDomain(compare.right.receipt.samples, compare.right.version.exclude),
  ]);
}
