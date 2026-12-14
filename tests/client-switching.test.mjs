import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { change, elements, fixture, link, mount, pick, project, projectView, projects } from './client-harness.mjs';

test('switching projects drops an old comparison and ignores responses after switching back', async (t) => {
  const host = await fixture(t);
  const panel = host.open('first');
  panel.render();
  host.take('view', 'alpha').reply(projectView('alpha'));
  await setImmediate();

  const chart = elements(panel.render()).find(({ props }) => props.onBrushEnd).props;
  chart.select(['p1']);
  const originalLink = link(panel.render());
  assert.deepEqual(originalLink.target.points, ['p1']);
  pick(panel.render(), '版本').onClick();
  pick(panel.render(), '比较 v1').onClick();
  const oldComparison = host.take('view', 'alpha');

  change(panel.render(), 'beta');
  const newProject = host.take('view', 'beta');
  oldComparison.reply(projectView('alpha', 'v1'));
  await setImmediate();
  assert.equal(link(panel.render()).disabled, true);
  newProject.reply(projectView('beta'));
  await setImmediate();
  assert.equal(project(panel.render()).value, 'beta');
  assert.deepEqual(link(panel.render()).target.points, []);
  assert.deepEqual(link(panel.render()).target.compare, []);

  change(panel.render(), 'alpha');
  host.take('view', 'alpha').reply(projectView('alpha'));
  await setImmediate();
  originalLink.receive({ ...projectView('alpha', 'v1'), path: '迟到的导出' });
  assert.equal(link(panel.render()).target.version, 'v2');
  assert.equal(host.saved.get('dshfw-project/first'), 'alpha');
});

test('a failed project switch retains the selection and ignores superseded project and activity errors', async (t) => {
  const host = await fixture(t);
  host.holdActivity();
  const panel = host.open('first');
  panel.render();
  host.take('view', 'alpha').reply(projectView('alpha'));
  await setImmediate();
  const chart = elements(panel.render()).find(({ props }) => props.onBrushEnd).props;
  chart.select(['p1']);
  const oldActivity = host.take('activity', 'alpha');
  change(panel.render(), 'beta');
  const oldSwitch = host.take('view', 'beta');
  change(panel.render(), '');
  host.take('view', '').fail('当前项目加载失败');
  await setImmediate();
  oldSwitch.fail('迟到的切换错误');
  oldActivity.fail('迟到的轮询错误');
  await setImmediate();

  const tree = panel.render();
  assert.equal(project(tree).value, 'alpha');
  assert.deepEqual(link(tree).target.points, ['p1']);
  assert.equal(link(tree).disabled, false);
  assert.equal(pick(tree, '当前项目加载失败').role, 'status');
  assert.ok(!elements(tree).some(({ props }) => props.children.includes('迟到的切换错误')));
});

test('an unmounted session cannot restore its old project or change another session', async (t) => {
  const host = await fixture(t);
  const original = host.open('first');
  original.render();
  const late = host.take('view', 'alpha');
  original.unmount();
  const current = host.open('second');
  current.render();
  host.take('view', 'beta').reply(projectView('beta'));
  await setImmediate();
  late.reply({ projects, log: [] });
  await setImmediate();

  assert.equal(project(current.render()).value, 'beta');
  assert.equal(host.saved.get('dshfw-project/first'), 'alpha');
  assert.equal(host.saved.get('dshfw-project/second'), 'beta');
});

test('switching during file reading does not import into the new canvas', async (t) => {
  let fileReader;
  globalThis.FileReader = class {
    readAsDataURL() { fileReader = this; }
  };
  t.after(() => delete globalThis.FileReader);
  const host = await fixture(t);
  const panel = host.open('first');
  panel.render();
  host.take('view', 'alpha').reply(projectView('alpha'));
  await setImmediate();

  const input = elements(panel.render()).find(({ props }) => props.type === 'file').props;
  input.onChange({ target: { files: [{ name: 'test.csv', size: 12 }] } });
  change(panel.render(), 'beta');
  host.take('view', 'beta').reply(projectView('beta'));
  await setImmediate();
  fileReader.result = 'data:text/csv;base64,YSxi';
  fileReader.onload();
  await setImmediate();

  assert.equal(project(panel.render()).value, 'beta');
  assert.ok(!host.requests.some(({ action }) => action === 'import'));
});

test('a late focus reply cannot restore the old conversation hint', async (t) => {
  let observe;
  globalThis.IntersectionObserver = class {
    constructor(callback) { observe = callback; }
    observe() {}
    disconnect() {}
  };
  t.after(() => delete globalThis.IntersectionObserver);
  const host = await fixture(t);
  const panel = host.open('first');
  panel.render();
  host.take('view', 'alpha').reply(projectView('alpha'));
  await setImmediate();
  const figureLink = mount(elements(panel.render()).find(({ props }) => props.receive));
  t.after(() => figureLink.unmount());
  figureLink.render();
  observe([{ isIntersecting: true }]);
  figureLink.render();
  const focus = host.take('focus', undefined);
  assert.equal(focus.params.target.id, 'alpha');

  change(panel.render(), 'beta');
  host.take('view', 'beta').reply(projectView('beta'));
  focus.reply({ ok: true });
  await setImmediate();
  assert.equal(host.hint('first'), null);
  const clear = host.take('focus', undefined);
  assert.equal(clear.params.clear, true);
  assert.equal(clear.params.token, focus.params.token);
  clear.reply({ ok: true });
  assert.equal(project(panel.render()).value, 'beta');
});
