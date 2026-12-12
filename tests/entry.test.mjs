import { test } from 'node:test';
import assert from 'node:assert/strict';

test('root index.js imports the built Host and registers one prefix route', async () => {
  const entry = await import('../index.js');
  assert.deepEqual(entry.inject, ['webServer', 'agents', 'tools']);
  assert.equal(typeof entry.apply, 'function');

  const routes = [];
  const ctx = {
    on() {},
    tools: {
      guard(check) {
        assert.equal(check({ name: 'other' }), undefined);
        assert.match(check({ name: 'figure_workbench' }), /当前会话/);
      },
      register(tool) {
        assert.equal(tool.name, 'figure_workbench');
      },
    },
    webServer: {
      register(route) {
        routes.push(route);
        return () => undefined;
      },
    },
    effect(execute) {
      return execute();
    },
  };
  entry.apply(ctx);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].kind, 'prefix');
  assert.equal(routes[0].path, '/dsh-figure-workbench');
  assert.equal(typeof routes[0].handler, 'function');
});

test('the client artifact is wrapped for window.__ModuleLoader__ and registers the native figure tab and selection indicator', async () => {
  let loaded;
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        loaded = value;
      },
    },
  };
  await import('../client.js?entry-test');
  assert.ok(loaded !== undefined, 'loader entry');
  assert.equal(loaded.id, '@gqy20/dsh-figure-workbench');
  assert.equal(typeof loaded.factory, 'function');

  const ReactStub = {
    createElement: () => null,
    createContext: () => ({}),
    Fragment: 'fragment',
    useSyncExternalStore: () => undefined,
    useMemo: () => undefined,
    useRef: () => ({ current: null }),
    useState: () => [undefined, () => undefined],
    useEffect: () => undefined,
    useLayoutEffect: () => undefined,
  };
  const moduleExports = loaded.factory((name) => {
    assert.equal(name, 'react');
    return ReactStub;
  });
  assert.equal(typeof moduleExports.apply, 'function');

  const registrations = [];
  const injections = [];
  const locale = {
    register: () => () => undefined,
    bind: () => (key) => key,
    getLocale: () => 'zh',
  };
  const slots = {
    inject(key, callback) {
      injections.push(key);
      callback();
      return () => undefined;
    },
    register(options) {
      registrations.push(options);
      return () => undefined;
    },
  };
  let tab, changed;
  let running = false;
  const session = {
    getSnapshot: () => ({ running }),
    subscribe(notify) {
      changed = notify;
      return () => {
        changed = undefined;
      };
    },
  };
  moduleExports.apply({
    effect: (execute) => execute(),
    slots,
    locale,
    sidebarRightTabs: {
      register(def) {
        tab = def;
        return () => {};
      },
    },
    sessions: {
      binding(id) {
        return id === 'a' ? { ctx: id, session } : undefined;
      },
    },
  });
  assert.equal(tab.kind, 'dsh-figure-workbench');
  assert.equal(registrations[0].key, tab.id);
  const transitions = [];
  const release = registrations[0].inject('a').watchRunning((state) => transitions.push(state));
  assert.deepEqual(transitions, [false]);
  running = true;
  changed();
  changed();
  assert.deepEqual(transitions, [false, true]);
  running = false;
  changed();
  changed();
  assert.deepEqual(transitions, [false, true, false]);
  release();
  assert.equal(changed, undefined);
  assert.deepEqual(injections, [
    'sidebar.right.pane.tab',
    'conversation.input.left',
    'conversation.session.header.actions',
  ]);
  assert.equal(registrations[1].inject('a').sessionId, 'a');
  assert.equal(registrations.length, 3);
  delete globalThis.window;
});
