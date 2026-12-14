import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { change, elements, fixture, link, pick, project, projectView } from './client-harness.mjs';

const comparison = (tree) => elements(tree).find(({ props }) => props.others && props.close);
const unmatched = (tree) => elements(tree).find(({ props }) => props.ids && props.view);

async function opened(t, points) {
  const host = await fixture(t);
  const panel = host.open('first');
  panel.render();
  host.take('view', 'alpha').reply(projectView('alpha', 'v2', points));
  await setImmediate();
  const chart = elements(panel.render()).find(({ props }) => props.onBrushEnd).props;
  return { host, panel, chart };
}

test('a comparison survives detail tabs and returns to the base version', async (t) => {
  const { host, panel } = await opened(t);
  pick(panel.render(), '版本').onClick();
  pick(panel.render(), '比较 v1').onClick();
  host.take('view', 'alpha').reply(projectView('alpha', 'v1'));
  await setImmediate();
  assert.equal(comparison(panel.render()).props.others.length, 1);
  assert.equal(comparison(panel.render()).props.back.version, 'v1');

  pick(panel.render(), '分析记录').onClick();
  assert.ok(!comparison(panel.render()), '详情区不显示对比');
  pick(panel.render(), '版本').onClick();
  assert.equal(comparison(panel.render()).props.others.length, 1, '返回版本后恢复对比');

  comparison(panel.render()).props.back.open();
  const request = host.requests.find(
    ({ action, params }) => action === 'view' && params.id === 'alpha' && params.version === 'v1',
  );
  assert.ok(request, '回到原版会打开基准版本');
  request.reply(projectView('alpha', 'v1'));
  await setImmediate();
  assert.equal(link(panel.render()).target.version, 'v1');
  assert.ok(!comparison(panel.render()), '回到原版后关闭对比');
});

test('opening another version keeps matching records selected and reports the rest', async (t) => {
  const { host, panel, chart } = await opened(t, [
    { id: 'p1', records: [1] },
    { id: 'p2', records: [2] },
  ]);
  chart.select(['p1', 'p2']);
  assert.deepEqual(link(panel.render()).target.points, ['p1', 'p2']);

  pick(panel.render(), '版本').onClick();
  pick(panel.render(), '打开').onClick();
  host.take('view', 'alpha').reply(projectView('alpha', 'v1', [{ id: 'p1', records: [1] }]));
  await setImmediate();
  const tree = panel.render();
  assert.equal(link(tree).target.version, 'v1');
  assert.deepEqual(link(tree).target.points, ['p1']);
  assert.deepEqual(unmatched(tree).props.ids, [2]);
  assert.equal(project(tree).value, 'alpha');
});

test('cancelling a trial keeps the selection and returns focus to its trigger', async (t) => {
  const { panel, chart } = await opened(t);
  chart.select(['p1']);
  const trigger = pick(panel.render(), '排除试算').ref;
  let focused = 0;
  trigger.current = { focus: () => focused++ };
  pick(panel.render(), '排除试算').onClick();
  assert.ok(pick(panel.render(), '试算依据'), '显示试算表单');
  pick(panel.render(), '取消').onClick();
  assert.equal(focused, 1);
  assert.deepEqual(link(panel.render()).target.points, ['p1']);
  assert.equal(link(panel.render()).target.version, 'v2');
});
