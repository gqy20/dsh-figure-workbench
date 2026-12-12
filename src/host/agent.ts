import { welchPlan } from '../shared/research.js';
import { parseTask } from './welch.js';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  resolveSelection,
  analyze,
  deliver,
  log,
  readOutput,
  planOf,
  revision,
  validate,
  stageRule,
  trial,
  journal,
} from './research.js';
import type { Plan, Research, Revision } from '../shared/research.js';
import { capabilities } from './runtime.js';
import { PACKAGE_ROOT } from './paths.js';

type Operations = Record<
  string,
  {
    description: string;
    run: (payload: string, signal: AbortSignal) => Promise<unknown>;
  }
>;

export class AgentBridge {
  async prepare(
    p: Research,
    base: Revision | undefined,
    selection: unknown,
    mode?: Plan['mode'],
    draft?: Plan,
    compare: string[] = [],
  ) {
    const selected = await resolveSelection(p, base, selection);
    const ids = selected.map((o) => o.id);
    if (base)
      for (let start = 0; start < ids.length; start += 500) {
        await log(p.id, 'selection.bound', JSON.stringify(ids.slice(start, start + 500)), base.id);
      }
    // A follow-up may revise or explain a pending proposal. It must never approve it.
    let projectDraft = draft === undefined ? undefined : planOf(draft);
    if (projectDraft) {
      if (projectDraft.mode !== 'full') throw Error('只能继续修改待确认的科研方案');
      projectDraft.exclusions = base?.plan.exclusions;
    }
    const requestedMode = projectDraft?.mode ?? mode ?? 'auto';
    if (
      !Array.isArray(compare) ||
      compare.length > 3 ||
      new Set(compare).size !== compare.length ||
      compare.some((id) => typeof id !== 'string' || !id || id === base?.id) ||
      (compare.length && !base)
    )
      throw Error('无效的对比版本');
    const comparison: Record<string, unknown>[] = [];
    if (compare.length && base) {
      await log(p.id, 'comparison.bound', JSON.stringify([base.id, ...compare]), base.id);
      for (const id of [base.id, ...compare]) {
        const version = revision(p, id)!;
        const output = await readOutput(p, version);
        comparison.push({
          version: id,
          title: version.plan.title,
          kind: version.plan.kind,
          objects: version.count,
          included: output.rows.length - version.dropped,
          dropped: version.dropped,
          analysis: output.analysis,
          exclusions: version.plan.exclusions?.map((step) => ({
            count: step.records.length,
            reason: step.reason,
          })),
        });
      }
    }
    let current = base,
      path = '',
      count = 0,
      trialParent = '';
    const currentVersion = () => {
      if (!current) throw Error('请先运行分析');
      return current;
    };
    const linkedRows = selected.map((pt) => pt.records);
    const activeIds = (out: Awaited<ReturnType<typeof readOutput>>) => {
      if (!linkedRows.length) return [];
      const byRecords = new Map(out.points.map((o) => [JSON.stringify(o.records), o.id]));
      return linkedRows.map((rows) => byRecords.get(JSON.stringify(rows))).filter((id): id is string => !!id);
    };
    const trace = async (id: string) => {
      const v = currentVersion(),
        out = await readOutput(p, v),
        point = out.points.find((o) => o.id === id);
      if (!point) throw Error('此版本没有该对象，请核对最新选择');
      return {
        version: v.id,
        point,
        inputs: point.records.slice(0, 20).map((i) => {
          const row = out.rows[i - 1];
          return { ...row, fileName: p.files[row.file].name };
        }),
        total: point.records.length,
        stages: v.validation.stages,
        annotations: v.validation.annotations,
      };
    };
    const skill = await readFile(join(PACKAGE_ROOT, 'skills', 'scientific-plotting', 'SKILL.md'), 'utf8');
    const context = async () => {
      const out = await readOutput(p, current);
      const selectedPoints = current ? activeIds(out) : [];
      return {
        skill,
        requestedMode,
        comparison,
        capabilities: capabilities(),
        files: p.files.map((f) => f.name),
        profiles: p.profiles,
        selectionVersion: base?.id,
        originalSelection: ids,
        selectedPoints,
        version: current?.id,
        plan: current && {
          ...current.plan,
          exclusions: current.plan.exclusions?.map((s) => ({ count: s.records.length, reason: s.reason })),
        },
        statistics: out.receipt?.primary,
        verification: current?.validation,
        pendingRule: p.proposal,
        ruleHistory: p.ruleHistory?.slice(-2),
        check: current?.verdict,
        policyChanged: current && JSON.stringify(current.policy) !== JSON.stringify(p.policy),
        policy: {
          ...p.policy,
          study: p.policy.study && { task: p.policy.study.task, requirements: p.policy.study.requirements },
        },
      };
    };
    function editable() {
      if (projectDraft || requestedMode === 'full') throw Error('请先处理待确认的科研方案');
      if (++count > 5) throw Error('本轮已达执行上限，请核对后继续');
    }
    const tools: Operations = {
      figure_environment: {
        description: '查看本轮模式、已留版依赖和实际运行环境。payload 为空字符串。',
        run: async () => ({
          requestedMode,
          fullAvailable: capabilities().full,
          version: current?.id,
          dependencies: current?.plan.dependencies ?? [],
          environment: current ? (await readOutput(p, current)).environment : undefined,
        }),
      },
      figure_governance: {
        description: '核对当前版 Host 过程、检查与退回原因，读取待确认草案、最近两次规则变更。无需参数。',
        run: async () => ({
          version: current?.id,
          check: current?.verdict,
          requiredEvidence: current?.requiredEvidence,
          proposal: p.proposal,
          history: p.ruleHistory?.slice(-2),
          events: (await journal(p.id))
            .filter((e) => e.version === current?.id || e.event.startsWith('rules.'))
            .filter((e) => !e.event.startsWith('tools/') && !e.event.endsWith('.bound'))
            .slice(-20),
        }),
      },
      figure_propose_rule: {
        description:
          '根据对话修改治理规则。JSON 字符串含 reason（原因）、check（完整 Monty Python 布尔检查，失败返回原因文本）、rules（专题约定）、instructions（项目约定）。后面三项可省略未修改的字段。Host 在当前及历史版本试跑，必须由用户在右栏确认。',
        run: async (s, signal) => {
          editable();
          const proposal = await stageRule(p, currentVersion().id, JSON.parse(s), signal);
          return {
            state: '仅试跑，等待用户在右栏确认，现行规则未变',
            tests: proposal.tests,
            reason: proposal.reason,
          };
        },
      },
      figure_trial: {
        description:
          '仅对提问时选中的对象做排除试算。payload 是纯文本试算理由，不传编号。保留原版，新版仅供比较，不替用户复核。',
        run: async (reason, signal) => {
          editable();
          const before = currentVersion();
          if (before.plan.mode === 'full') throw Error('完整科研版请在画布确认试算');
          const out = await readOutput(p, before),
            targets = activeIds(out);
          if (!targets.length || targets.length !== selected.length)
            throw Error('请先在图中选择要试算的对象，试算只对当前选择生效');
          const next = await trial(p, before, targets, reason, signal);
          current = next;
          trialParent = before.id;
          const changed = await readOutput(p, next);
          return {
            version: next.id,
            base: before.id,
            check: next.verdict,
            requiredEvidence: next.requiredEvidence,
            excluded: changed.receipt?.excluded,
            before: out.receipt?.primary ?? out.analysis,
            after: changed.receipt?.primary ?? changed.analysis,
            verification: next.validation,
          };
        },
      },
      figure_inspect: {
        description: '查看限定范围的原始行和处理结果。payload 为首条记录号，从 1 开始。',
        run: async (s) => {
          const out = await readOutput(p, current),
            start = Math.max(0, (Number(s) || 1) - 1);
          return {
            version: current?.id,
            rows: out.rows.slice(start, start + 5),
            dropped: out.dropped?.slice(0, 20),
            points: out.points?.slice(0, 20),
          };
        },
      },
      figure_selection: {
        description:
          '读取提问时所选对象与原始记录编号，始终绑定提问版本。payload 为起始对象序号，从 1 开始，每页 20 个。',
        run: async (s) => {
          if (!base || !ids.length) return { total: 0, points: [] };
          const start = Math.max(0, Math.trunc(Number(s) || 1) - 1);

          return {
            version: base.id,
            total: ids.length,
            points: selected.slice(start, start + 20),
          };
        },
      },
      figure_trace: { description: '查看一个图形对象的来源。payload 为 p1 这样的对象编号。', run: trace },
      figure_clean: {
        description:
          '独立清洗并保存数据表。payload 为 JSON 字符串 {title,clean}。clean 是逐行 Monty Python 代码，输入 row、file、sheet、index，最后返回任意列的字典。保留样本编号，缺失用 None。后续分析自动继承。无需绘图。',
        run: async (s, signal) => {
          editable();
          const input = JSON.parse(s);
          if (Object.keys(input).some((k) => !['clean', 'title'].includes(k)))
            throw Error('只接受 clean 和 title');
          current = await analyze(
            p,
            current?.id ?? '',
            {
              kind: 'table',
              title: input.title ?? '清洗结果',
              clean: input.clean,
              map: '',
              reduce: '',
              xlabel: '',
              ylabel: '',
            },
            'DSH Agent',
            signal,
          );
          const out = await readOutput(p, current);
          return {
            version: current.id,
            records: out.rows.length,
            verification: current.validation,
            check: out.verdict,
            preview: out.rows.slice(0, 3).map((r) => r.cleaned),
          };
        },
      },
      figure_edit: {
        description:
          '只改已有图的外观。标注选中的点优先调用此工具，payload 传 {"annotation":"待核查"}。还可传 title、xlabel、ylabel、colors、kind。以返回的 verification.annotations 为准。',
        run: async (s, signal) => {
          editable();
          const v = currentVersion(),
            patch = JSON.parse(s);
          if (!v.count || v.plan.mode === 'full') throw Error('请选择已绘制的轻量图，完整科研方案须重新确认');
          if (
            !patch ||
            Array.isArray(patch) ||
            typeof patch !== 'object' ||
            Object.keys(patch).some(
              (k) => !['annotation', 'title', 'xlabel', 'ylabel', 'kind', 'colors'].includes(k),
            )
          )
            throw Error('不支持的外观设置');
          const { annotation, ...options } = patch;
          const plan: Plan = { ...structuredClone(v.plan), ...options };
          if (annotation !== undefined) {
            const out = await readOutput(p, v),
              targets = activeIds(out);
            if (targets.length !== 1 || selected.length !== 1) throw Error('请在当前图上选择一个对应的对象');
            if (typeof annotation !== 'string' || !annotation.trim() || annotation.length > 60)
              throw Error('标注须为 1–60 字');
            const records = selected[0].records;
            if (plan.welch) {
              const sample = out.rows[records[0] - 1].raw[plan.welch.mapping.sampleId].trim();
              const appearance = plan.welch.appearance ?? {};
              plan.welch.appearance = {
                ...appearance,
                annotations: { ...appearance.annotations, [sample]: annotation.trim() },
              };
            } else {
              plan.labels = [
                ...(plan.labels ?? []).filter((l) => JSON.stringify(l.records) !== JSON.stringify(records)),
                { records, text: annotation.trim() },
              ];
            }
          }
          current = await analyze(p, v.id, plan, 'DSH Agent', signal);
          return {
            version: current.id,
            verification: current.validation,
            check: current.verdict,
            primary: (await readOutput(p, current)).receipt?.primary,
          };
        },
      },
      figure_welch: {
        description:
          '按当前清洗表或原始表的列做双侧 Welch t 检验并生成分组散点图。payload 为 JSON 字符串 {mapping:{sampleId,group,value},primaryPair?:[组名,组名]}。任务配置已提供时可传空字符串。不可提供证据。',
        run: async (s, signal) => {
          if (projectDraft || requestedMode === 'full') throw Error('请先处理待确认的科研方案');
          if (++count > 5) throw Error('此引用已达到重试上限');
          const previous = current?.plan.welch ?? p.policy.study?.task;
          const patch = s.trim() ? JSON.parse(s) : {};
          if (
            !patch ||
            Array.isArray(patch) ||
            typeof patch !== 'object' ||
            Object.keys(patch).some(
              (k) => !['mapping', 'primaryPair', 'groupOrder', 'appearance'].includes(k),
            )
          )
            throw Error('只接受列映射、比较组、分组顺序和外观设置');
          if (previous?.appearance && patch.appearance) {
            const prior = previous.appearance;
            const next = patch.appearance;
            patch.appearance = { ...prior, ...next };
            for (const key of ['annotations', 'labels', 'markers'] as const)
              if (next[key]) patch.appearance[key] = { ...prior[key], ...next[key] };
          }
          const task = parseTask({ ...previous, ...patch });
          const plan = welchPlan(task, current?.plan.welch ? current.plan.colors : p.policy.study?.colors);
          if (current?.plan.welch) {
            const { title, xlabel, ylabel } = current.plan;
            Object.assign(plan, { title, xlabel, ylabel });
          }
          current = await analyze(p, current?.id ?? '', plan, 'DSH Agent', signal);
          const receipt = (await readOutput(p, current)).receipt!;
          return {
            version: current.id,
            verification: current.validation,
            check: current.verdict,
            primary: receipt.primary,
            invalid: receipt.invalid.slice(0, 20),
            invalidCount: receipt.invalid.length,
            groups: receipt.groupStats,
            pairs: receipt.pairs,
            excluded: receipt.excluded,
          };
        },
      },
      figure_run: {
        description:
          '轻量模式隔离运行并留版，完整科研模式仅提交脚本和项目依赖供用户确认。payload 为完整 Plan JSON 字符串。',
        run: async (s, signal) => {
          if (++count > 5) throw Error('此引用已达到重试上限，请核对后重新引用');
          const plan = planOf(JSON.parse(s));
          if (plan.mode === 'full') {
            if (!capabilities().full) throw Error('完整科研模式需要 Windows 与 uv，请说明当前环境限制');
            projectDraft = { ...plan, exclusions: current?.plan.exclusions };
            await log(
              p.id,
              'environment.proposed',
              '脚本 SHA-256 ' +
                createHash('sha256').update(plan.script!).digest('hex') +
                ' · ' +
                JSON.stringify(plan.dependencies),
              current?.id,
            );
            return '草案已提交，等待研究者在分析记录页确认。尚未安装依赖、运行或留版。';
          }
          if (projectDraft || requestedMode === 'full') throw Error('完整科研模式需要 mode=full 的脚本草案');
          current = await analyze(p, current?.id ?? '', plan, 'DSH Agent', signal);
          return {
            version: current.id,
            verification: current.validation,
            objects: current.count,
            dropped: current.dropped,
            check: current.verdict,
            analysis: (await readOutput(p, current)).analysis,
          };
        },
      },
      figure_validate: {
        description: '核对当前版文件指纹、规则和人工复核。payload 为空字符串。',
        run: async () => {
          const v = currentVersion();
          try {
            await validate(p, v);
          } catch (error) {
            await log(p.id, 'check.failed', String(error), v.id);
            throw error;
          }
          return '检查通过';
        },
      },
      figure_export: {
        description: '用户明确要求正式导出时使用。payload 为空字符串。',
        run: async () => {
          if (projectDraft) throw Error('科研脚本尚待确认');
          path = await deliver(p, currentVersion());
          return path;
        },
      },
    };
    return {
      context,
      tools,
      result: () => ({ version: current?.id ?? '', projectDraft, path, trialParent }),
    };
  }
}
