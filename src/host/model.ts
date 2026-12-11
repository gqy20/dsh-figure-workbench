/**
 * The small model hop for declarative plotting scripts.
 *
 * Only the instruction, the selected object identity and the current
 * declarative script leave this process. No data values, no p values, no keys
 * are sent, and the reply can only become an allow-listed JSON patch.
 */
import type { ModelStatus, PrimaryComparison, SelectedObject } from '../shared/types.js';

const DEFAULT_ENDPOINT =
  'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions';
const DEFAULT_MODEL = 'qwen3.8-max';
const PROMPT_VERSION = 'figure-script-v1';
const TIMEOUT_MS = 25_000;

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

function credential(): { name: string; key: string } | undefined {
  for (const name of ['QIANWEN_API_KEY', 'DASHSCOPE_API_KEY']) {
    const value = process.env[name];
    if (typeof value === 'string' && value.trim().length > 0) return { name, key: value.trim() };
  }
  return undefined;
}

export function modelStatus(): ModelStatus {
  const found = credential();
  const model = process.env.FIGURE_WORKBENCH_MODEL ?? DEFAULT_MODEL;
  return {
    available: found !== undefined,
    model,
    hint:
      found === undefined
        ? '宿主没有配置 QIANWEN_API_KEY 或 DASHSCOPE_API_KEY；自然语言请求会如实报告不可用，点选、排除、标注和保存仍可直接操作。'
        : `模型服务已配置（${model}），只发送作图指令、已选对象和当前声明式脚本。`,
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
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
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

export async function generateScript(request: ScriptRequest): Promise<ScriptGenerated> {
  const found = credential();
  if (found === undefined) {
    return {
      ok: false,
      code: 'model-unavailable',
      message:
        '宿主没有配置 QIANWEN_API_KEY 或 DASHSCOPE_API_KEY，无法生成绘图脚本。点选、点形、标注、拖动标签、排除与保存不受影响。',
    };
  }
  const model = process.env.FIGURE_WORKBENCH_MODEL ?? DEFAULT_MODEL;
  const endpoint = process.env.FIGURE_WORKBENCH_MODEL_URL ?? DEFAULT_ENDPOINT;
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
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userContent },
  ];
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${found.key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        enable_thinking: false,
        max_tokens: 700,
        response_format: { type: 'json_object' },
      }),
    });
  } catch (error) {
    return {
      ok: false,
      code: 'model-failed',
      message: `模型连接失败：${error instanceof Error ? error.message : String(error)}`,
      model: { name: model, promptVersion: PROMPT_VERSION, promptChars: userContent.length },
    };
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    return {
      ok: false,
      code: 'model-failed',
      message: `模型服务返回 ${response.status}${body.length > 0 ? `：${body.slice(0, 200)}` : ''}`,
      model: { name: model, promptVersion: PROMPT_VERSION, promptChars: userContent.length },
    };
  }
  let content = '';
  try {
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    content = body.choices?.[0]?.message?.content ?? '';
  } catch (error) {
    return {
      ok: false,
      code: 'model-failed',
      message: `模型响应无法解析：${error instanceof Error ? error.message : String(error)}`,
      model: { name: model, promptVersion: PROMPT_VERSION, promptChars: userContent.length },
    };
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
