import assert from 'node:assert/strict';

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

export const react = {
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

export function mount({ type, props }) {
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

export function elements(tree) {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (tree?.props) return [tree, ...elements(tree.props.children)];
  return [];
}

export function pick(tree, label) {
  const item = elements(tree).find(({ props }) => props['aria-label'] === label || props.children[0] === label);
  assert.ok(item, '找不到控件 ' + label);
  return item.props;
}

export const projects = [{ id: 'alpha', name: '甲' }, { id: 'beta', name: '乙' }];
const defaultPoints = [{ id: 'p1', records: [1] }];
export function projectView(id, version = 'v2', points = defaultPoints, versionIds = ['v1', 'v2']) {
  const plan = { kind: 'scatter', title: id };
  const versions = versionIds.map((key, index) => ({
      id: key,
      parent: index ? versionIds[index - 1] : '',
      plan,
      count: points.length + 5,
      validation: {},
    }));
  return {
    projects,
    project: { id, name: id, policy: {}, profiles: [], files: [], versions },
    version: versions.find(({ id }) => id === version),
    output: { points, rows: [{ raw: {} }, { raw: {} }], dropped: [], profiles: [] },
    log: [],
  };
}

export async function fixture(t, remembered = { first: 'alpha', second: 'beta' }) {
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

export const project = (tree) => pick(tree, '科研项目');
export const change = (tree, id) => project(tree).onChange({ target: { value: id } });
export const link = (tree) => elements(tree).find(({ props }) => props.receive).props;
