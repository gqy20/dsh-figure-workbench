import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

let active;
function hook(make) {
  const index = active.index++;
  if (!Object.hasOwn(active.hooks, index)) active.hooks[index] = make();
  return active.hooks[index];
}

function effect(callback, deps) {
  const saved = hook(() => ({}));
  if (saved.deps && deps?.length === saved.deps.length && deps.every((dep, index) => Object.is(dep, saved.deps[index])))
    return;
  saved.deps = deps;
  active.effects.push(() => {
    saved.cleanup?.();
    saved.cleanup = callback();
  });
}

const react = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  useState(initial) {
    const item = hook(() => ({ value: typeof initial === 'function' ? initial() : initial }));
    return [item.value, (next) => {
      item.value = typeof next === 'function' ? next(item.value) : next;
    }];
  },
  useReducer(reducer, initial) {
    const [value, set] = react.useState(initial);
    return [value, (action) => set((old) => reducer(old, action))];
  },
  useRef: (current) => hook(() => ({ current })),
  useMemo: (calculate) => calculate(),
  useEffect: effect,
  useLayoutEffect: effect,
  useSyncExternalStore: (_, snapshot) => snapshot(),
};

function mount({ type, props }) {
  const state = { hooks: [], effects: [], index: 0 };
  return {
    render() {
      state.index = 0;
      active = state;
      const tree = type(props);
      active = undefined;
      for (const apply of state.effects.splice(0)) apply();
      return tree;
    },
    unmount() {
      for (const item of state.hooks) item?.cleanup?.();
    },
  };
}

function elements(tree) {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (tree?.props) return [tree, ...elements(tree.props.children)];
  return [];
}

function pick(tree, label) {
  const item = elements(tree).find(({ props }) => props['aria-label'] === label || props.children[0] === label);
  assert.ok(item, '找不到控件 ' + label);
  return item.props;
}

const projects = [{ id: 'alpha', name: '甲' }, { id: 'beta', name: '乙' }];
function projectView(id, version = 'v2') {
  const plan = { kind: 'scatter', title: id };
  const versions = ['v1', 'v2'].map((key) => ({ id: key, plan, count: 2, validation: {} }));
  return {
    projects,
    project: { id, name: id, policy: {}, profiles: [], files: [], versions },
    version: versions.find(({ id }) => id === version),
    output: { points: [{ id: 'p1', records: [1] }], rows: [{ raw: {} }], dropped: [], profiles: [] },
    log: [],
  };
}

async function fixture(t, remembered = { first: 'alpha', second: 'beta' }) {
  let loaded;
  const saved = new Map(Object.entries(remembered).map(([session, id]) => ['dshfw-project/' + session, id]));
  t.mock.method(globalThis, 'fetch', (url, { body }) => {
    const params = JSON.parse(body);
    const action = url.split('/').at(-1);
    if (action === 'activity' && !holdActivity) return Promise.resolve(Response.json({ tick: 0 }));
    const { promise, resolve } = Promise.withResolvers();
    requests.push({
      action,
      params,
      reply: (data) => resolve(Response.json(data)),
      fail: (message) => resolve(Response.json({ ok: false, message }, { status: 400 })),
    });
    return promise;
  });
  const requests = [];
  let holdActivity = false;
  globalThis.window = {
    __ModuleLoader__: { load: (value) => (loaded = value) },
    confirm: () => true,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.localStorage = {
    getItem: (key) => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.localStorage;
  });
  await import('../client.js?switching=' + t.name);
  const slots = new Map();
  loaded.factory(() => react).apply({
    effect: (callback) => callback(),
    slots: {
      inject: (_, callback) => callback(),
      register: ({ name }, component) => slots.set(name, component),
    },
    sidebarRightTabs: { register() {} },
    locale: { bind: () => (key) => key, getLocale: () => 'zh' },
  });
  return {
    saved,
    requests,
    hint: (sessionId) => slots.get('conversation.input.left')({ sessionId }),
    holdActivity() { holdActivity = true; },
    open(sessionId) {
      const canvas = slots.get('sidebar.right.pane.tab')({ sessionId, watchRunning: () => undefined });
      assert.equal(canvas.props.key, sessionId);
      const panel = mount(elements(canvas.type(canvas.props)).find(({ props }) => props.sessionId === sessionId));
      t.after(() => panel.unmount());
      return panel;
    },
    take(action, id) {
      const index = requests.findIndex((entry) => entry.action === action && entry.params.id === id);
      assert.notEqual(index, -1, '找不到请求 ' + action + ' ' + id);
      return requests.splice(index, 1)[0];
    },
  };
}

const project = (tree) => pick(tree, '科研项目');
const change = (tree, id) => project(tree).onChange({ target: { value: id } });
const link = (tree) => elements(tree).find(({ props }) => props.receive).props;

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
