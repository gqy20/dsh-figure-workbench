// DOM timing for the real client bundle in headless Edge/Chrome. A loopback server
// serves the built client and forwards research calls to the Host, so the figures,
// selections and comparisons come from the real pipeline.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ResearchController } from '../host/host.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const home = await mkdtemp(join(tmpdir(), 'dshfw-browser-'));
process.env.DSH_HOME = home;
const controller = new ResearchController();
const sizes = (process.argv[2] ?? '1440x900,1152x720').split(',').map((s) => s.split('x').map(Number));
const shots = process.argv[3];

const react = await build({
  stdin: {
    contents: "export { default as React } from 'react'; export * as ReactDOM from 'react-dom/client';",
    resolveDir: root,
    loader: 'tsx',
  },
  bundle: true, write: false, format: 'iife', globalName: 'Harness', platform: 'browser',
  logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' },
});
const client = await readFile(join(root, 'client.js'), 'utf8');
const harness = `
(async () => {
  const React = window.Harness.React, { createRoot } = window.Harness.ReactDOM;
  const exports = window.__entry.factory((name) => {
    if (name === 'react') return React;
    throw Error('unexpected require: ' + name);
  });
  const slots = new Map();
  exports.apply({
    effect: (fn) => fn(),
    slots: {
      inject(name, register) { register(); return () => {}; },
      register(options, component) { slots.set(options.name, component); return () => {}; },
    },
    sidebarRightTabs: { register() { return () => {}; } },
    locale: { bind: () => (key) => key, getLocale: () => 'zh' },
    sessions: { binding() { return undefined; } },
  });
  createRoot(document.getElementById('root')).render(
    React.createElement(slots.get('sidebar.right.pane.tab'), { sessionId: 'bench', watchRunning: () => () => {} }),
  );
  window.__bench = {
    raf2: () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    async until(fn, timeout = 90000) {
      const start = performance.now();
      while (!fn()) {
        if (performance.now() - start > timeout)
          throw Error('等待界面超时 · ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400));
        await new Promise((done) => setTimeout(done, 5));
      }
    },
    async timed(start, done) { await this.until(done); await this.raf2(); return performance.now() - start; },
    click(target) { target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); },
    change(target, value) {
      target.value = value;
      target.dispatchEvent(new Event(target.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    },
    button(text) { return [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text)); },
    select(label) { return document.querySelector('[aria-label="' + label + '"]'); },
    async api(action, body) {
      const response = await fetch('/dsh-figure-workbench/research/' + action, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok || data.ok === false) throw Error(data.message || action);
      return data;
    },
  };
  window.__bench.ready = true;
})();
`;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://loopback');
    const send = (type, body) => {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    if (url.pathname === '/') return send('text/html', '<!doctype html><meta charset="utf-8"><div id="root"></div><script>window.__ModuleLoader__={load(e){window.__entry=e}}</script><script src="/react.js"></script><script src="/client.js"></script><script src="/harness.js"></script>');
    if (url.pathname === '/react.js') return send('text/javascript', react.outputFiles[0].text);
    if (url.pathname === '/client.js') return send('text/javascript', client);
    if (url.pathname === '/harness.js') return send('text/javascript', harness);
    if (url.pathname.startsWith('/dsh-figure-workbench/research/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      const action = url.pathname.split('/').at(-1);
      try {
        return send('application/json', JSON.stringify(await controller.dispatch(action, body)));
      } catch (error) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, message: String(error.message ?? error) }));
      }
    }
    res.writeHead(404);
    res.end();
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const browser = [
  process.env.DSHFW_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((candidate) => candidate && existsSync(candidate));
if (!browser) throw Error('未找到 Chrome 或 Edge，可设置 DSHFW_BROWSER');
const profile = await mkdtemp(join(tmpdir(), 'dshfw-chrome-'));
const debug = 9300 + Math.floor(Math.random() * 500);
const child = spawn(browser, [
  '--headless=new', '--remote-debugging-port=' + debug, '--user-data-dir=' + profile,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect() {
  for (let i = 0; i < 100; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json();
      const page = targets.find((target) => target.type === 'page');
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((done, reject) => {
          ws.onopen = done;
          ws.onerror = reject;
        });
        let id = 0;
        const waiting = new Map();
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.id && waiting.has(message.id)) {
            waiting.get(message.id)(message);
            waiting.delete(message.id);
          }
        };
        const send = (method, params = {}) =>
          new Promise((done, reject) => {
            const next = ++id;
            waiting.set(next, (message) =>
              message.error ? reject(Error(message.error.message)) : done(message.result),
            );
            ws.send(JSON.stringify({ id: next, method, params }));
          });
        return {
          send,
          async evaluate(expression) {
            const result = await send('Runtime.evaluate', {
              expression, awaitPromise: true, returnByValue: true,
            });
            if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? '页面脚本失败');
            return result.result.value;
          },
          close: () => ws.close(),
        };
      }
    } catch {
      // The browser is still starting.
    }
    await sleep(100);
  }
  throw Error('浏览器调试端口未就绪');
}

const scenario = async () => {
  const B = window.__bench;
  const out = { import: [], select: [], page: [], four: [] };
  const points = () => [...document.querySelectorAll('.fw-target')];
  const plots = (n) => document.querySelectorAll('main svg').length >= n;
  const others = (n) => document.querySelectorAll('[title="移出对比"]').length >= n;
  const rowText = () => document.querySelector('.fw-data-table tbody tr')?.textContent;
  for (let run = 0; run < 1; run++) {
    if (!B.button('示例数据')) {
      B.change(B.select('科研项目'), '');
      await B.until(() => B.button('示例数据'));
    }
    await B.until(() => B.button('示例数据') && !B.button('示例数据').disabled);
    let start = performance.now();
    B.click(B.button('示例数据'));
    await B.until(() => B.button('本地快速绘图'));
    B.click(B.button('本地快速绘图'));
    out.import.push(await B.timed(start, () => points().length >= 22));
  }
  const id = localStorage.getItem('dshfw-project/bench');
  for (let version = 1; version <= 3; version++)
    await B.api('trial', { id, version: 'v' + version, points: ['p' + version], reason: '浏览器基线试算' });
  B.change(B.select('科研项目'), id);
  await B.until(() => B.button('版本'));
  for (let run = 0; run < 10; run++) {
    const target = points()[(run * 7) % points().length];
    const label = target.getAttribute('aria-label');
    let start = performance.now();
    B.click(target);
    out.select.push(
      await B.timed(start, () =>
        document.querySelector('.fw-target[aria-pressed="true"]')?.getAttribute('aria-label') === label &&
        document.querySelector('.fw-record'),
      ),
    );
  }
  B.click(B.button('数据'));
  await B.until(() => rowText());
  for (let run = 0; run < 10; run++) {
    const before = rowText();
    const next = B.select(run % 2 ? '上一个记录分页' : '下一个记录分页');
    let start = performance.now();
    B.click(next);
    out.page.push(await B.timed(start, () => rowText() && rowText() !== before));
  }
  for (let run = 0; run < 5; run++) {
    B.click(B.button('版本'));
    await B.until(() => B.select('比较 v3'));
    B.click(B.select('比较 v3'));
    await B.until(() => others(1) && B.select('添加对比版本')?.querySelector('option[value="v2"]'));
    B.change(B.select('添加对比版本'), 'v2');
    await B.until(() => others(2) && B.select('添加对比版本')?.querySelector('option[value="v1"]'));
    let start = performance.now();
    B.change(B.select('添加对比版本'), 'v1');
    out.four.push(
      await B.timed(start, () => others(3) && plots(4)),
    );
  }
  return out;
};

const summary = (times) => {
  const sorted = [...times].sort((a, b) => a - b);
  return Object.fromEntries(
    Object.entries({ first: times[0], median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] })
      .map(([key, value]) => [key, Number(value.toFixed(1))]),
  );
};

let page;
try {
  page = await connect();
  await page.send('Page.enable');
  const report = {};
  for (const [width, height] of sizes) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 600; i++) {
      if (await page.evaluate('!!(window.__bench && window.__bench.ready)').catch(() => false)) break;
      await sleep(100);
    }
    const times = await page.evaluate(`(${scenario.toString()})()`);
    report[`${width}×${height}`] = Object.fromEntries(
      Object.entries(times).map(([step, values]) => [step, { runs: values.length, ...summary(values) }]),
    );
    if (shots) {
      await mkdir(shots, { recursive: true });
      const png = await page.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(shots, `compare-${width}x${height}.png`), Buffer.from(png.data, 'base64'));
    }
  }
  console.table(
    Object.entries(report).flatMap(([size, steps]) =>
      Object.entries(steps).map(([step, values]) => ({ size, step, ...values })),
    ),
  );
} finally {
  page?.close();
  child.kill();
  server.close();
  await rm(home, { recursive: true, force: true });
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
}
