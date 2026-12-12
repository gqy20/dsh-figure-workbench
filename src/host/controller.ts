import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PACKAGE_ROOT } from './paths.js';
import { AgentBridge } from './agent.js';
import {
  log,
  loadResearch,
  createResearch,
  view,
  analyze,
  trial,
  deliver,
  revision,
  review,
  saveRules,
  validate,
} from './research.js';

export class ResearchController {
  private locked = new Set<string>();
  constructor(readonly bridge: AgentBridge) {}
  async dispatch(action: string, body: Record<string, any>) {
    let projectDraft;
    let id = String(body.id ?? ''),
      version = String(body.version ?? ''),
      note = '',
      path = '',
      proposal = '';
    if (action === 'view') return view(id, version, this.bridge.model);
    if (action === 'cancel') {
      this.bridge.cancel(id);
      return { ok: true };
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
      const project = await createResearch(files);
      return view(project.id, '', this.bridge.model);
    }
    if (this.locked.has(id)) throw Error('该项目仍在运行');
    this.locked.add(id);
    try {
      const p = await loadResearch(id),
        v = revision(p, version);
      if (action === 'run') {
        if (body.plan?.mode === 'full' && body.approveFull !== true) throw Error('请先确认科研脚本与项目依赖');
        version = (await analyze(p, version, body.plan, '工作台')).id;
      } else if (action === 'trial' && v && version) {
        version = (await trial(p, v, body.points, body.reason)).id;
      } else if (action === 'rules') {
        await saveRules(p, body.policy);
        note = '已保存规则。重新分析后新规则生效。';
      } else if (action === 'ask') {
        try {
          ({ version, note, path, proposal, projectDraft } = await this.bridge.ask(
            p,
            v,
            body.points,
            String(body.prompt ?? ''),
            body.mode === 'full' || body.mode === 'light' ? body.mode : undefined,
            body.projectDraft,
            body.compare,
          ));
        } catch (error) {
          await log(id, 'agent.failed', String(error), version);
          throw error;
        }
      } else if (v && action === 'review') {
        await review(p, v, body.reason);
        note = '复核依据已绑定到 ' + v.id;
      } else if (v && action === 'validate') {
        await validate(p, v);
        note = '文件、规则和复核记录检查通过';
      } else if (v && action === 'export') {
        path = await deliver(p, v);
      } else throw Error('请先选择已保存的分析版本');
      return { ...(await view(id, version, this.bridge.model)), note, path, proposal, projectDraft };
    } finally {
      this.locked.delete(id);
    }
  }
}
