import { randomUUID } from 'node:crypto';
import type { AgentBridge } from './agent.js';
import type { ModelStatus, PrimaryComparison, SelectedObject } from '../shared/types.js';
const PROMPT_VERSION = 'figure-script-dsh';
const SYSTEM_PROMPT = [
  '你是分组散点图的声明式脚本助手，只改外观与边际分布声明。',
  '只输出一个 JSON 对象，不要 Markdown、不要代码块、不要解释。',
  '输出格式：{"summary":"一句中文说明","script":{...}} 或 {"summary":"为什么不能完成","script":null}。',
  'script 允许的字段只有：',
  '- "schemaVersion": 1',
  '- "markers": {"分组名": "circle" | "triangle-open" | "square" | "diamond"}',
  '- "labels": {"样本编号": {"dx": -240~240, "dy": -200~200}}',
  '- "annotations": {"样本编号": "1-60 字标注"}',
  '- "marginals": null 或 {"side":"right","bins":4~24 的整数,"show":"count"|"density"}',
  '边际分布会按分组分别绘制、保留组标识，并共用同一数值范围。',
  '不要输出 JavaScript、Python、HTML、数据值或编造的 p 值；不得增删样本。',
  '超出现有字段的请求，script 返回 null，并在 summary 说明限制。',
].join('\n');

export function modelStatus(bridge?: AgentBridge): ModelStatus {
  const model = bridge?.model ?? '';
  return {
    available: !!model,
    model,
    hint: model ? '使用 DSH 宿主模型 ' + model : '请在 DSH 配置默认模型。直接操作仍可用。',
  };
}

export interface ScriptRequest {
  instruction: string;
  selected: SelectedObject;
  groupOrder: string[];
  valueColumn: string;
  primary: PrimaryComparison | null;
  currentScript: Record<string, unknown>;
  sampleIds: string[];
}

export interface ScriptGenerated {
  ok: boolean;
  code?: string;
  message?: string;
  summary?: string;
  script?: Record<string, unknown> | null;
  raw?: string;
  model?: { name: string; promptVersion: string; promptChars: number };
}

function parseLoose(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

function selectedText(selected: SelectedObject): string {
  if (selected.kind === 'sample') return `样本 ${selected.sampleId}（分组 ${selected.group}）`;
  if (selected.kind === 'group') return `分组 ${selected.group}`;
  return '未选择对象';
}

export async function generateScript(
  bridge: AgentBridge,
  cwd: string,
  request: ScriptRequest,
): Promise<ScriptGenerated> {
  const model = bridge?.model ?? '';
  if (!model) return { ok: false, code: 'model-unavailable', message: '请先在 DSH 配置默认模型' };
  const primary = request.primary;
  const userContent = [
    `作图指令：${request.instruction}`,
    `已选对象：${selectedText(request.selected)}`,
    `可用分组：${request.groupOrder.join('、')}`,
    `数值列：${request.valueColumn}（任何数值都不下发）`,
    primary === null
      ? '主要比较：未配置'
      : `主要比较：${primary.key.replace('-', '–')}（p=${primary.p ?? '不可计算'}，n=${primary.n1}/${primary.n2}）`,
    '当前声明式绘图脚本（不含数据）：',
    JSON.stringify(request.currentScript, null, 2),
  ].join('\n');
  let content = '';
  try {
    content = await bridge.run({
      id: randomUUID(),
      cwd,
      prompt: SYSTEM_PROMPT + '\n' + userContent,
      persist: false,
      tools: {},
    });
  } catch (error) {
    return { ok: false, code: 'model-failed', message: String(error) };
  }
  const parsed = parseLoose(content);
  const modelInfo = { name: model, promptVersion: PROMPT_VERSION, promptChars: userContent.length };
  if (typeof parsed !== 'object' || parsed === null) {
    return {
      ok: false,
      code: 'model-bad-response',
      message: '模型没有返回约定的 JSON 对象，未应用任何改动。',
      raw: content.slice(0, 2000),
      model: modelInfo,
    };
  }
  const record = parsed as Record<string, unknown>;
  const summary = typeof record.summary === 'string' ? record.summary.slice(0, 300) : '';
  if (record.script === null || record.script === undefined) {
    return {
      ok: false,
      code: 'model-declined',
      message: summary.length > 0 ? summary : '模型认为请求超出了受限绘图脚本能表达的范围。',
      raw: content.slice(0, 2000),
      model: modelInfo,
    };
  }
  if (typeof record.script !== 'object' || Array.isArray(record.script)) {
    return {
      ok: false,
      code: 'model-bad-response',
      message: '模型返回的 script 不是 JSON 对象，未应用任何改动。',
      raw: content.slice(0, 2000),
      model: modelInfo,
    };
  }
  return {
    ok: true,
    summary,
    script: record.script as Record<string, unknown>,
    raw: content.slice(0, 4000),
    model: modelInfo,
  };
}
