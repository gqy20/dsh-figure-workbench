import { test } from 'node:test';
import assert from 'node:assert/strict';

test('root index.js imports the built Host and registers one prefix route', async () => {
  const entry = await import('../index.js');
  assert.deepEqual(entry.inject, ['webServer', 'agents', 'agentDefaultModel', 'tools']);
  assert.equal(typeof entry.apply, 'function');

  const routes = [];
  const ctx = {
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

test('the client artifact is wrapped for window.__ModuleLoader__ and registers both slots', async () => {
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
  moduleExports.apply({ slots, locale });
  assert.deepEqual(injections, ['sidebar.panellist', 'main']);
  assert.equal(registrations.length, 2);
  assert.equal(registrations[0].name, 'sidebar.panellist');
  assert.equal(registrations[0].id, 'dsh-figure-workbench');
  assert.equal(registrations[1].name, 'main');
  assert.equal(registrations[1].key, 'dsh-figure-workbench');
  assert.equal(typeof registrations[1].inject, 'function');
  delete globalThis.window;
});
