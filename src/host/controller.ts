import { SessionLinks } from './links.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PACKAGE_ROOT } from './paths.js';
import { AgentBridge } from './agent.js';
import {
  log,
  loadResearch,
  editToken,
  reuse,
  createResearch,
  view,
  analyze,
  trial,
  deliver,
  revision,
  review,
  saveRules,
  validate,
  activity,
  decideRule,
  stageRule,
} from './research.js';

interface Execution {
  agent?: { session: { header: { id: string } } };
  signal: AbortSignal;
  callId: string;
}
const INVALID_REFERENCE = '引用不属于当前会话或已过期，请在右栏重新引用';
type Task = {
  project: Awaited<ReturnType<typeof loadResearch>>;
  task: Awaited<ReturnType<AgentBridge['prepare']>>;
};
type Reference = Task & { sessionId: string; cursor: number; expires: number };
export class ResearchController {
  private refs = new Map<string, Reference>();
  private resolve(ref: string, sessionId?: string) {
    const entry = this.refs.get(ref);
    if (entry && entry.sessionId === sessionId && entry.expires > Date.now()) return entry;
  }

  // Only guard this plugin's tool. The native conversation keeps its own DSH permissions.
  readonly guard = (exec: Execution & { name: string; arguments?: { ref?: string; action?: string } }) => {
    if (exec.name !== this.tool.name) return;
    const entry = this.resolve(exec.arguments?.ref ?? '', exec.agent?.session.header.id);
    if (!entry) return INVALID_REFERENCE;
    if (exec.arguments?.action === 'figure_export' && entry.task.result().projectDraft)
      return '科研脚本尚待确认';
  };

  // The tool receives an opaque reference. Model arguments cannot choose a project or session.
  readonly tool = {
    name: 'figure_workbench',
    description:
      '交互改图。仅使用当前会话本轮提供的 ref。先调用 context，按其中 operations、skill 和规则操作。清洗用 figure_clean，选中点标注用 figure_edit，查来源用 figure_trace，排除试算用 figure_trial，解释治理用 figure_governance，修改规则用 figure_propose_rule，payload 为其字符串输入。不得通过其他工具改写项目或代替人工确认。',
    parameters: {
      type: 'object',
      required: ['ref', 'action'],
      additionalProperties: false,
      properties: { ref: { type: 'string' }, action: { type: 'string' }, payload: { type: 'string' } },
    },
    output: { schema: { type: 'string' }, render: (_: unknown, text: string) => [{ type: 'text', text }] },
    execute: async (args: { ref: string; action: string; payload?: string }, exec: Execution) => {
      const entry = this.resolve(args.ref, exec.agent?.session.header.id);
      if (!entry) throw Error(INVALID_REFERENCE);

      const { action, payload = '' } = args;
      exec.signal.throwIfAborted();
      if (typeof payload !== 'string' || payload.length > 32000) throw Error('无效的工具参数');
      const { task, project } = entry;
      if (action !== 'context' && !Object.hasOwn(task.tools, action)) throw Error('无效的绘图工具或参数');
      const { id } = project;
      if (this.locked.has(id)) throw Error('该项目仍在运行');
      this.locked.add(id);
      try {
        const latest = await loadResearch(id);
        if (
          latest.proposal?.id !== project.proposal?.id ||
          latest.versions.length !== project.versions.length ||
          latest.versions.some(
            (v, i) => v.hashes['review.json'] !== project.versions[i].hashes['review.json'],
          ) ||
          JSON.stringify(latest.policy) !== JSON.stringify(project.policy)
        )
          throw Error('版本或规则已更新，请重新引用');
        exec.signal.throwIfAborted();
        if (action === 'context') {
          await log(id, 'tools/context', exec.callId, task.result().version);
          return JSON.stringify({
            ...(await task.context()),
            pendingPlan: task.result().projectDraft && {
              ...task.result().projectDraft,
              exclusions: undefined,
            },
            latestResult: task.result().version,
            operations: Object.fromEntries(Object.entries(task.tools).map(([k, v]) => [k, v.description])),
          });
        }
        await log(id, 'tools.started', action, task.result().version);
        const result = await task.tools[action].run(payload, exec.signal);
        if (
          [
            'figure_clean',
            'figure_trial',
            'figure_edit',
            'figure_run',
            'figure_welch',
            'figure_propose_rule',
            'figure_export',
          ].includes(action)
        )
          entry.cursor++;
        await log(id, 'tools/result', action + ' · 完成 · ' + exec.callId, task.result().version);
        return JSON.stringify(result);
      } catch (error) {
        entry.cursor++;
        await log(
          id,
          'tools.failed',
          action + ' · ' + String((error as Error).message).slice(-400),
          task.result().version,
        );
        throw error;
      } finally {
        this.locked.delete(id);
      }
    },
  };

  private locked = new Set<string>();
  constructor(readonly bridge = new AgentBridge()) {}
  readonly links: SessionLinks = new SessionLinks(async (target) => {
    const result = await this.dispatch('reference', target);
    if (!('ref' in result) || !result.ref) throw Error(INVALID_REFERENCE);
    return result.ref;
  });
  revoke = (ref: string) => {
    this.refs.delete(ref);
  };
  private remember(sessionId: string, value: Task) {
    const ref = randomUUID();
    for (const [key, item] of this.refs) if (item.expires <= Date.now()) this.refs.delete(key);
    if (this.refs.size >= 16) this.refs.delete(this.refs.keys().next().value!);
    this.refs.set(ref, { sessionId, ...value, cursor: 0, expires: Date.now() + 30 * 60_000 });
    return ref;
  }
  async dispatch(action: string, body: Record<string, any>) {
    let id = String(body.id ?? ''),
      version = String(body.version ?? ''),
      note = '',
      path = '';
    if (action === 'activity') return activity(id, body.tick);
    if (action === 'view') return view(id, version);
    if (action === 'focus') return this.links.focus(body);
    if (action === 'updates') {
      const ref = body.token ? this.links.result(body.sessionId, body.token) : body.ref;
      if (!ref) return { cursor: 0 };
      const entry = this.resolve(ref, body.sessionId);
      if (!entry) return { expired: true };
      const { cursor } = entry;
      if (!cursor || (cursor === body.cursor && (!body.token || body.lastRef === ref))) return { cursor };
      const { version, ...changes } = entry.task.result();
      const trialBase =
        changes.trialParent &&
        entry.project.versions.find((v) => v.id === version)?.parent === changes.trialParent
          ? await view(entry.project.id, changes.trialParent)
          : undefined;
      return { ...(await view(entry.project.id, version)), ...changes, trialBase, cursor, ref };
    }
    if (!id && action !== 'import') throw Error('请选择项目');
    if (action === 'import') {
      const files =
        body.example === true
          ? [
              {
                name: 'lesson9.csv',
                data: (await readFile(join(PACKAGE_ROOT, 'examples', 'lesson9.csv'))).toString('base64'),
              },
            ]
          : body.files;
      let config =
          body.example === true
            ? JSON.parse(await readFile(join(PACKAGE_ROOT, 'projects', 'lesson9', 'project.json'), 'utf8'))
            : undefined,
        configIndex = -1;
      if (Array.isArray(files) && files.length === 2) {
        for (const [index, file] of files.entries()) {
          if (!/\.json$/i.test(file.name)) continue;
          const raw = Buffer.from(files[index].data, 'base64')
            .toString('utf8')
            .replace(/^\uFEFF/, '');
          const parsed = JSON.parse(raw);
          if (
            parsed?.mapping?.sampleId &&
            parsed.mapping.group &&
            parsed.mapping.value &&
            (parsed.evidence || parsed.requirements || parsed.primaryPair || parsed.groupOrder)
          ) {
            if (config) throw Error('仅可搭配一个任务配置');
            config = parsed;
            configIndex = index;
          }
        }
      }
      const project = await createResearch(
        config ? files.filter((_: unknown, i: number) => i !== configIndex) : files,
        config,
      );
      return view(project.id, '');
    }
    if (this.locked.has(id)) throw Error('该项目仍在运行');
    this.locked.add(id);
    try {
      const p = await loadResearch(id),
        v = revision(p, version);
      if (body.editToken !== undefined && editToken(p) !== body.editToken)
        throw Error('项目已在其他窗口更新，请重新打开项目后再操作');
      if (action === 'reuse' && v && version) return reuse(p, v, body.files);
      if (action === 'run') {
        if (body.plan?.mode === 'full' && body.approveFull !== true)
          throw Error('请先确认科研脚本与项目依赖');
        version = (await analyze(p, version, body.plan, '工作台')).id;
      } else if (action === 'trial' && v && version) {
        version = (await trial(p, v, body.points, body.reason)).id;
      } else if (action === 'decideRule' && v && version) {
        const approve = body.approve === true;
        await decideRule(p, v, body.token, approve);
        note = approve ? '规则已启用，原版保留。请重新运行后再导出。' : '草案已放弃，现行规则未变。';
        if (approve && v.plan.mode !== 'full') {
          try {
            const next = await analyze(p, v.id, v.plan, '规则更新');
            version = next.id;
            note = '';
          } catch (error) {
            note = '规则已启用，重新检查失败。' + String(error);
          }
        }
      } else if (action === 'revertRule' && v && version) {
        const last = p.ruleHistory?.at(-1);
        if (!last || last.time !== body.time) throw Error('规则历史已变化，请重新核对');
        await stageRule(p, version, { ...last.previous, reason: '恢复上次变更前的规则' });
      } else if (action === 'rules') {
        await saveRules(p, body.policy);
        note = '已保存规则。重新分析后新规则生效。';
      } else if (action === 'reference') {
        if (!version && v) throw Error('项目已有新版本，请刷新后重新引用');
        const { sessionId } = body;
        if (!sessionId || typeof sessionId !== 'string' || sessionId.length > 256)
          throw Error('请先打开会话');
        const task = await this.bridge.prepare(p, v, body.points, body.mode, body.projectDraft, body.compare);
        const ref = this.remember(sessionId, { project: p, task });
        await log(id, 'reference.bound', sessionId + ' · ' + ref.slice(0, 8), v?.id);
        return { ref };
      } else if (v && action === 'review') {
        await review(p, v, body.reason, body.evidence);
        note = '复核依据已绑定到 ' + v.id;
      } else if (v && action === 'validate') {
        await validate(p, v);
        note = '文件、规则和复核记录检查通过';
      } else if (v && action === 'export') {
        path = await deliver(p, v);
      } else throw Error('请先选择已保存的分析版本');
      return { ...(await view(id, version)), note, path };
    } finally {
      this.locked.delete(id);
    }
  }
}
