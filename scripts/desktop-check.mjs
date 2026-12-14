// Real DSH desktop acceptance in an isolated profile.
//
// The first run initializes tmp/desktop-check/home and seeds a non-secret
// placeholder API key, so the native welcome window is not created on later
// runs. The script installs the current build, drives the real right sidebar,
// exercises import, source inspection, records, rules, Welch, review, export
// and replay, and captures two window sizes. It never touches the daily DSH
// profile; cleanup only targets processes whose command line contains the
// isolated --user-data-dir.
import { _electron } from 'playwright-core';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const value = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const reset = has('--reset');
const replay = !has('--no-replay');
const tgzArg = value('--tgz');
const workspace = join(root, 'tmp', 'desktop-check');
const home = join(workspace, 'home');
const userData = join(workspace, 'user-data');
const shots = join(workspace, 'screenshots');
const packDir = join(workspace, 'pack');
const localAppData = process.env.LOCALAPPDATA ?? '';
const exe =
  process.env.DSHFW_DSH_EXE ??
  join(localAppData, 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe');
const cli =
  process.env.DSHFW_DSH_CLI ??
  join(
    localAppData,
    'Programs',
    'DeepSeek Harness',
    'resources',
    'runtime',
    'cli',
    'bin',
    'dsh.cmd',
  );
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

let activePid;

function requireFile(path, label) {
  if (!existsSync(path)) throw Error(`未找到${label}：${path}`);
}

function run(command, commandArgs, options = {}) {
  return execFileSync(command, commandArgs, {
    cwd: options.cwd ?? root,
    encoding: 'utf8',
    stdio: options.stdio ?? ['ignore', 'pipe', 'inherit'],
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout,
    env: options.env ?? process.env,
  });
}

function cmd(command, options = {}) {
  const result = spawnSync(command, {
    cwd: options.cwd ?? root,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout,
    env: options.env ?? process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    const detail = String(result.stderr ?? '').trim();
    throw Error(`命令失败 (${result.status})：${command}\n${detail}`);
  }
  return result.stdout;
}

function killTree(pid) {
  if (!pid) return;
  const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = String(result.stderr ?? result.stdout ?? '').trim();
    if (detail) console.warn('进程树清理：' + detail);
  }
}

async function killStragglers(dir) {
  if (!dir || !dir.includes('desktop-check')) return;
  const script = `
$target = $env:DSHFW_USER_DATA
Get-CimInstance Win32_Process | Where-Object {
  $_.Name -eq 'DeepSeek Harness.exe' -and $_.CommandLine -and $_.CommandLine.Contains($target)
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
`;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, DSHFW_USER_DATA: dir },
      stdio: 'ignore',
    });
  } catch (error) {
    console.warn('残留进程检查失败：' + error.message);
  }
}

async function waitForWindow(app, predicate, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const page = app.windows().find(predicate);
    if (page) return page;
    await sleep(250);
  }
  return undefined;
}

async function waitForMain(app, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const main = app.windows().find((page) => page.url().startsWith('dsh-app://app'));
    if (main) {
      const ready = await main
        .getByText('请选择模型', { exact: true })
        .first()
        .isVisible()
        .catch(() => false);
      if (ready) return main;
    }
    await sleep(250);
  }
  return app.windows().find((page) => page.url().startsWith('dsh-app://app'));
}

async function hideWelcomeWindow(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const show = BrowserWindow.prototype.show;
    BrowserWindow.prototype.show = function (...args) {
      try {
        if (this.webContents.getURL().includes('welcome.html')) return;
      } catch {
        // The window may not have a web contents yet.
      }
      return show.apply(this, args);
    };
  });
}

async function skipWelcome(app, timeout = 15000) {
  const welcome = await waitForWindow(
    app,
    (page) => page.url().includes('welcome.html'),
    timeout,
  );
  if (!welcome) return false;
  await welcome.waitForFunction(() => typeof window.dshWelcome?.skip === 'function', {
    timeout: 15000,
  });
  await welcome.evaluate(() => window.dshWelcome.skip());
  return true;
}

async function assertWelcomeHidden(app) {
  const visible = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().some(
      (win) => win.webContents.getURL().includes('welcome.html') && win.isVisible(),
    ),
  );
  assert.equal(visible, false, '欢迎窗口仍然可见');
}

async function launch() {
  return _electron.launch({
    executablePath: exe,
    args: ['--user-data-dir=' + userData],
    env: { ...process.env, DSH_HOME: home, CI: 'true', DSH_DESKTOP_OPEN_DEVTOOLS: '0' },
    cwd: workspace,
    timeout: 45000,
  });
}

async function closeDesktop(app) {
  if (!app) return;
  const pid = app.process()?.pid;
  let closed = false;
  try {
    await Promise.race([
      app.close(),
      sleep(8000).then(() => {
        throw Error('关闭超时');
      }),
    ]);
    closed = true;
  } catch (error) {
    console.warn('DSH 未正常退出，改用进程树清理：' + error.message);
  }
  if (!closed) killTree(pid);
  await killStragglers(userData);
}

async function initProfile() {
  requireFile(exe, 'DeepSeek Harness');
  requireFile(cli, 'dsh CLI');
  await mkdir(home, { recursive: true });
  await mkdir(userData, { recursive: true });
  await mkdir(shots, { recursive: true });
  const app = await launch();
  try {
    await hideWelcomeWindow(app);
    await skipWelcome(app);
    await assertWelcomeHidden(app);
    const main = await waitForMain(app);
    assert.ok(main, '初始化后没有进入工作区');
  } finally {
    await closeDesktop(app);
  }
  await sleep(1000);
}

async function packPlugin() {
  if (tgzArg) {
    requireFile(tgzArg, '候选包');
    return resolve(tgzArg);
  }
  run(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'inherit' });
  await mkdir(packDir, { recursive: true });
  const output = cmd(`pnpm pack --json --pack-destination "${packDir}"`);
  return JSON.parse(output.replace(/^\uFEFF/, '')).filename;
}

async function installPlugin(tgz) {
  const profile = join(home, 'profiles', 'desktop');
  requireFile(join(profile, 'package.json'), '桌面配置');
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const output = cmd(`"${cli}" plugin --profile desktop add "${tgz}" --offline`, {
        cwd: workspace,
        env: { ...process.env, DSH_HOME: home, CI: 'true' },
      });
      console.log(output.trim().split('\n').slice(-4).join('\n'));
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
      await sleep(1500);
    }
  }
  if (lastError) throw lastError;
  const manifest = JSON.parse(await readFile(join(profile, 'package.json'), 'utf8'));
  assert.ok(
    manifest.dependencies?.['@gqy20/dsh-figure-workbench'],
    '安装后桌面配置缺少插件依赖',
  );
  assert.ok(
    manifest.dsh?.profile?.bundles?.includes('@gqy20/dsh-figure-workbench'),
    '安装后桌面配置未启用插件 bundle',
  );
  const installed = JSON.parse(
    await readFile(
      join(profile, 'node_modules', '@gqy20', 'dsh-figure-workbench', 'package.json'),
      'utf8',
    ),
  );
  assert.equal(installed.version, pkg.version, '安装的插件版本与当前构建不一致');
  run(process.execPath, [join(root, 'scripts', 'check-install.mjs'), profile], {
    stdio: 'inherit',
  });
}

async function dismissStartup(page) {
  for (const name of ['继续', '开始使用', '知道了', '我知道了']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.isVisible().catch(() => false)) await button.click().catch(() => {});
  }
  await page.keyboard.press('Escape').catch(() => {});
  await page
    .getByText('请选择模型', { exact: true })
    .first()
    .waitFor({ timeout: 60000 })
    .catch(() => {});
}

async function openWorkbench(page) {
  await dismissStartup(page);
  const existing = page.locator('.dshfw-root').first();
  if (await existing.isVisible().catch(() => false)) return existing;
  const entry = page.getByText('交互改图', { exact: true }).first();
  if (!(await entry.isVisible().catch(() => false))) {
    const toggle = page.getByRole('button', { name: '打开右侧边栏', exact: true });
    if (await toggle.isVisible().catch(() => false)) await toggle.click();
    else await page.keyboard.press('Control+Shift+b').catch(() => {});
  }
  await entry.waitFor({ timeout: 30000 });
  await entry.click();
  await page.locator('.dshfw-root').first().waitFor({ timeout: 30000 });
  return page.locator('.dshfw-root').first();
}

async function resetWorkbench(page) {
  const panel = page.locator('.dshfw-root').first();
  if (await panel.isVisible().catch(() => false)) {
    const select = panel.getByLabel('科研项目');
    if (await select.isVisible().catch(() => false)) {
      await select.selectOption('');
      await panel.getByRole('button', { name: /^示例数据/ }).waitFor({ timeout: 30000 });
      return panel;
    }
  }
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('dshfw-project/')) localStorage.removeItem(key);
  });
  return openWorkbench(page);
}

async function setSize(app, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const win = BrowserWindow.getAllWindows().find((item) =>
        item.webContents.getURL().startsWith('dsh-app://app'),
      );
      if (!win) throw new Error('主窗口不存在');
      win.unmaximize();
      win.setContentSize(size.width, size.height);
      win.center();
      win.show();
    },
    { width, height },
  );
  await sleep(500);
}

async function capture(app, page, width, height) {
  await setSize(app, width, height);
  const actual = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  await page.screenshot({ path: join(shots, `desktop-${width}x${height}.png`) });
  console.log(`截图 ${width}×${height}（实际 ${actual.width}×${actual.height}）`);
  assert.ok(
    Math.abs(actual.width - width) <= 2 && Math.abs(actual.height - height) <= 2,
    `窗口尺寸 ${actual.width}×${actual.height} 与 ${width}×${height} 不符`,
  );
}

async function fillEvidence(page) {
  for (const field of ['设备', '故障', '来源', '记录时间']) {
    const input = page.getByLabel('S03 ' + field, { exact: true });
    if (await input.isVisible().catch(() => false)) await input.fill('桌面回归' + field);
  }
}

async function exerciseFileEntry(page) {
  const panel = await resetWorkbench(page);
  const dropzone = panel.getByRole('button', { name: '导入数据', exact: true });
  await dropzone.waitFor({ timeout: 30000 });
  await page.evaluate(() => {
    const target = document.querySelector('.fw-dropzone');
    const data = new DataTransfer();
    data.items.add(
      new File(['sample,group,value\nS01,A,1\nS02,B,2\n'], 'drop.csv', { type: 'text/csv' }),
    );
    target.dispatchEvent(
      new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  });
  await page.waitForFunction(
    () => document.querySelector('.fw-dropzone')?.getAttribute('data-dragging') === 'true',
  );
  await page.evaluate(() => {
    const target = document.querySelector('.fw-dropzone');
    target.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(
    () => document.querySelector('.fw-dropzone')?.getAttribute('data-dragging') === 'false',
  );
  await page.evaluate(() => {
    const target = document.querySelector('.fw-dropzone');
    const data = new DataTransfer();
    data.items.add(
      new File(['sample,group,value\nS01,A,1\nS02,B,2\n'], 'drop.csv', { type: 'text/csv' }),
    );
    target.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  });
  await panel.getByRole('button', { name: /^本地快速绘图/ }).waitFor({ timeout: 60000 });
  const droppedName = await panel
    .getByLabel('科研项目')
    .locator('option:checked')
    .innerText();
  assert.match(droppedName, /drop\.csv/);
  console.log('通过：拖放高亮、取消与导入');

  await resetWorkbench(page);
  const chooserPromise = page.waitForEvent('filechooser');
  await dropzone.focus();
  await page.keyboard.press('Enter');
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'keyboard.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('sample,group,value\nS01,A,1\nS02,B,2\n'),
  });
  await panel.getByRole('button', { name: /^本地快速绘图/ }).waitFor({ timeout: 60000 });
  const keyboardName = await panel
    .getByLabel('科研项目')
    .locator('option:checked')
    .innerText();
  assert.match(keyboardName, /keyboard\.csv/);
  console.log('通过：键盘选文件');
}

async function exercise(page, app) {
  const panel = page.locator('.dshfw-root').first();
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const starts = (name) => panel.getByRole('button', { name: new RegExp('^' + name) });

  await starts('示例数据').click();
  await starts('本地快速绘图').waitFor({ timeout: 60000 });
  await starts('本地快速绘图').click();
  await page.locator('.fw-target').first().waitFor({ timeout: 60000 });
  const points = await page.locator('.fw-target').count();
  assert.ok(points >= 22, `快速绘图只生成 ${points} 个点，期望至少 22 个`);

  const s03 = page.locator('.fw-target[aria-label^="S03 ·"]');
  await s03.waitFor({ timeout: 30000 });
  assert.match(await s03.getAttribute('aria-label'), /^S03 · A · \d+ · 15 · 1 条来源$/);
  await s03.click();
  const source = page.locator('.fw-source-name').first();
  await source.waitFor({ timeout: 30000 });
  const sourceText = (await source.innerText()).replace(/\s+/g, ' ');
  assert.match(sourceText, /lesson9\.csv/);
  assert.match(sourceText, /第 4 条/);
  const record = page.locator('.fw-record').first();
  await record.waitFor({ timeout: 30000 });
  const recordText = (await record.innerText()).replace(/\s+/g, ' ');
  assert.match(recordText, /原始记录/);
  assert.match(recordText, /S03/);
  assert.match(recordText, /15\.0/);
  const detail = (await page.locator('.fw-source-grid').first().innerText()).replace(/\s+/g, ' ');
  assert.match(detail, /绘图值/);
  assert.match(detail, /15/);
  console.log('通过：示例导入、快速绘图、S03 来源与原始记录');

  await button('数据').click();
  await page.locator('.fw-data-table tbody tr').first().waitFor({ timeout: 30000 });
  const tableText = (await page.locator('.fw-data-table').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  assert.match(tableText, /S03/);
  assert.match(tableText, /15\.0/);
  const next = page.getByRole('button', { name: '下一个记录分页', exact: true });
  await next.waitFor({ timeout: 10000 });
  const before = await page.locator('.fw-data-table tbody').innerText();
  await next.click();
  await page.waitForFunction(
    (previous) => document.querySelector('.fw-data-table tbody')?.innerText !== previous,
    before,
    { timeout: 10000 },
  );
  const after = await page.locator('.fw-data-table tbody').innerText();
  assert.notEqual(after, before);
  await page.getByRole('button', { name: '上一个记录分页', exact: true }).click();
  await page.waitForFunction(
    (text) => document.querySelector('.fw-data-table tbody')?.innerText === text,
    before,
    { timeout: 10000 },
  );
  console.log('通过：原始记录表与分页');

  await button('规则').click();
  const governance = page.locator('.fw-governance').first();
  await governance.waitFor({ timeout: 30000 });
  assert.equal(await governance.isVisible(), true);
  const rulesText = (await governance.innerText()).replace(/\s+/g, ' ');
  assert.match(rulesText, /现行规则/);
  assert.match(rulesText, /项目约定/);
  console.log('通过：项目规则面板');

  await button('数据').click();
  await button('原始记录').click();
  const welch = button('Welch 检验');
  await welch.waitFor({ timeout: 30000 });
  await welch.click();
  const receipt = page.locator('section[aria-label="统计回执"]').first();
  await receipt.waitFor({ timeout: 60000 });
  const receiptText = (await receipt.innerText()).replace(/\s+/g, ' ');
  assert.match(receiptText, /A-B/);
  assert.match(receiptText, /0\.\d+/);
  console.log('通过：Welch 统计回执');

  await s03.click();
  await button('属性').click();
  const annotation = page.getByLabel('样本标注', { exact: true });
  await annotation.waitFor({ timeout: 30000 });
  await annotation.fill('重点样本');
  const exportButton = page.getByRole('button', { name: /^正式导出 v\d+$/ }).first();
  const beforeVersion = await exportButton.getAttribute('aria-label');
  await button('运行并留版').click();
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[aria-label^="正式导出 "]')?.getAttribute('aria-label') !== previous,
    beforeVersion,
    { timeout: 60000 },
  );
  await s03.click();
  await button('属性').click();
  assert.equal(await page.getByLabel('样本标注', { exact: true }).inputValue(), '重点样本');
  console.log('通过：样本标注与外观留版');

  await exportButton.click();
  const review = page.getByLabel('复核依据', { exact: true });
  const status = page
    .locator('.fw-status')
    .filter({ hasText: '导出包含原始文件' })
    .first();
  const reviewWait = review
    .waitFor({ timeout: 30000 })
    .then(() => 'review')
    .catch(() => undefined);
  const statusWait = status
    .waitFor({ timeout: 30000 })
    .then(() => 'exported')
    .catch(() => undefined);
  const outcome = await Promise.race([reviewWait, statusWait]);
  if (!outcome) {
    const text = (await page.locator('.fw-status').allInnerTexts().catch(() => [])).join(' | ');
    throw Error('导出未进入复核或完成：' + text);
  }
  if (outcome === 'review') {
    await fillEvidence(page);
    await review.fill('桌面真机回归：S07、S19 原始值无效，S03 证据已补全。');
    await button('记录本版复核依据').click();
    await page
      .getByText('本版复核依据', { exact: false })
      .first()
      .waitFor({ timeout: 30000 });
    await exportButton.click();
  }
  await status.waitFor({ timeout: 120000 });
  const statusText = await status.innerText();
  const exportDir = statusText
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^[A-Za-z]:[\\/]/.test(line) || line.startsWith('/'));
  assert.ok(exportDir, '未找到导出目录：' + statusText);
  console.log('通过：逐项复核与正式导出');

  if (replay) {
    requireFile(join(exportDir, 'replay.mjs'), '导出复算脚本');
    run(process.execPath, [join(exportDir, 'replay.mjs')], {
      cwd: exportDir,
      stdio: 'inherit',
      timeout: 180000,
      env: {
        ...process.env,
        UV_PYTHON: process.env.UV_PYTHON ?? '3.13.6',
        PYTHONUTF8: '1',
      },
    });
    console.log('通过：导出目录复算');
  }

  await button('来源').click();
  await capture(app, page, 1440, 900);
  await capture(app, page, 1152, 720);
  await exerciseFileEntry(page);
}

async function main() {
  requireFile(exe, 'DeepSeek Harness');
  requireFile(cli, 'dsh CLI');
  if (reset) await rm(workspace, { recursive: true, force: true });
  await mkdir(home, { recursive: true });
  await mkdir(userData, { recursive: true });
  await mkdir(shots, { recursive: true });
  const tgz = await packPlugin();
  console.log(`候选包 ${tgz}`);
  if (!existsSync(join(home, 'profiles', 'desktop', 'package.json'))) {
    console.log('初始化隔离桌面配置（首次运行可能出现一次欢迎页，脚本会自动关闭）…');
    await initProfile();
  } else {
    console.log('复用隔离桌面配置');
  }
  await installPlugin(tgz);
  console.log('启动 DSH 桌面…');
  const app = await launch();
  activePid = app.process().pid;
  try {
    await hideWelcomeWindow(app);
    await skipWelcome(app);
    await assertWelcomeHidden(app);
    const page = await waitForMain(app);
    assert.ok(page, '主窗口未就绪');
    await setSize(app, 1440, 900);
    await resetWorkbench(page);
    await exercise(page, app);
    const dshVersion = cmd(`"${cli}" --version`, {
      env: { ...process.env, DSH_HOME: home, CI: 'true' },
    }).trim();
    console.log('\nDSH 桌面真机检查通过');
    console.log(`  DSH ${dshVersion} · 插件 ${pkg.version}`);
    console.log(`  隔离配置 ${home}`);
    console.log(`  截图 ${shots}`);
    console.log(
      '  覆盖：示例导入、快速绘图、S03 来源与原始记录、记录分页、规则面板、Welch、标注、复核、导出、键盘选文件、拖放' +
        (replay ? '、复算' : ''),
    );
  } finally {
    await closeDesktop(app);
    activePid = undefined;
  }
}

process.on('exit', () => {
  if (activePid) killTree(activePid);
});
process.on('SIGINT', () => {
  if (activePid) killTree(activePid);
  process.exit(130);
});

try {
  await main();
} catch (error) {
  console.error('\nDSH 桌面真机检查失败：' + String(error?.stack ?? error));
  process.exitCode = 1;
}



