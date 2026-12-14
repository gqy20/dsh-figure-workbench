// Desktop upgrade acceptance in an isolated DSH profile.
//
// Installs the previous package, creates a project with a rule, a version and
// a review through the real Host, then installs the candidate and verifies the
// old project in the real desktop: rules, review, version, export and replay.
// The welcome window is kept hidden and closed through its own skip action, and
// every launch is closed in finally. Only the isolated profile is touched.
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
const previousArg = value('--previous');
const candidateArg = value('--candidate');
const replay = !has('--no-replay');
const workspace = join(root, 'tmp', 'desktop-upgrade');
const home = join(workspace, 'home');
const userData = join(workspace, 'user-data');
const shots = join(workspace, 'screenshots');
const packDir = join(workspace, 'pack');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const marker = '升级兼容性：原始值以 mg 记录';
const reviewReason = '升级回归：旧版规则与复核记录必须保留';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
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
  if (!dir || !dir.includes('desktop-')) return;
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

async function capture(app, page, width, height, name) {
  await setSize(app, width, height);
  await page.screenshot({ path: join(shots, name) });
}

function resolveDesktop() {
  requireFile(exe, 'DeepSeek Harness');
  requireFile(cli, 'dsh CLI');
}

async function packCandidate() {
  if (candidateArg) {
    requireFile(candidateArg, '候选包');
    return resolve(candidateArg);
  }
  run(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'inherit' });
  await mkdir(packDir, { recursive: true });
  const output = cmd(`pnpm pack --json --pack-destination "${packDir}"`);
  return JSON.parse(output.replace(/^\uFEFF/, '')).filename;
}

function resolvePrevious() {
  const candidates = [
    previousArg,
    join(root, '.pack', 'gqy20-dsh-figure-workbench-0.5.0.tgz'),
    join(root, 'tmp', 'release-v050', 'registry-v050.tgz'),
  ].filter(Boolean);
  for (const candidate of candidates) if (existsSync(candidate)) return resolve(candidate);
  throw Error('未找到旧版包，请用 --previous 指定 0.5.0 的 tgz');
}

function versionOf(tgz) {
  return JSON.parse(run('tar', ['--force-local', '-xOf', tgz, 'package/package.json'])).version;
}

async function initProfile() {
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

async function install(tgz, expectedVersion) {
  const profile = join(home, 'profiles', 'desktop');
  requireFile(join(profile, 'package.json'), '桌面配置');
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const output = cmd(`"${cli}" plugin --profile desktop add "${tgz}" --offline`, {
        cwd: workspace,
        env: { ...process.env, DSH_HOME: home, CI: 'true' },
      });
      console.log(output.trim().split('\n').slice(-3).join('\n'));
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
  assert.equal(installed.version, expectedVersion, '安装的插件版本与预期不符');
}

async function call(page, action, body) {
  return page.evaluate(
    async ({ action, body }) => {
      const response = await fetch('/dsh-figure-workbench/research/' + action, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok || data.ok === false) throw Error(data.message || action);
      return data;
    },
    { action, body },
  );
}

async function seedOldProject(app) {
  const page = await waitForMain(app);
  assert.ok(page, '旧版主窗口未就绪');
  await openWorkbench(page);
  const imported = await call(page, 'import', { example: true });
  const project = imported.project;
  assert.ok(project?.id, '旧版导入没有返回项目');
  await call(page, 'rules', {
    id: project.id,
    policy: { ...project.policy, instructions: marker },
  });
  const plan = {
    title: '升级兼容性',
    xlabel: 'group',
    ylabel: 'value',
    kind: 'scatter',
    map: `sample = row.get("sample_id", "").strip()
group = row.get("group", "").strip()
value = row.get("value", "").strip()
if not sample or not group or not value:
    result = {"drop":"编号、分组或数值缺失"}
else:
    try:
        result = {"x":group, "y":float(value), "series":group}
    except ValueError:
        result = {"drop":"非数值"}
result`,
    reduce: '',
    analysis: '',
    colors: ['#2f6fed', '#0f7c66', '#b4661b'],
    welch: {
      mapping: { sampleId: 'sample_id', group: 'group', value: 'value' },
      primaryPair: ['A', 'B'],
      groupOrder: ['A', 'B', 'C'],
    },
  };
  const runView = await call(page, 'run', { id: project.id, plan });
  const version = runView.version;
  assert.ok(version?.id, '旧版运行没有返回版本');
  const evidence = ['S03', 'S07', 'S19'].map((sampleId) => ({
    sampleId,
    device: '升级测试设备',
    failure: '升级测试故障',
    source: '升级测试来源',
    recordedAt: '2026-12-14',
    status: 'documented',
  }));
  const reviewed = await call(page, 'review', {
    id: project.id,
    version: version.id,
    reason: reviewReason,
    evidence,
  });
  assert.equal(reviewed.review, reviewReason, '旧版复核没有写入');
  const agentsPath = join(
    home,
    'figure-workbench',
    'research',
    project.id,
    'workspace',
    'AGENTS.md',
  );
  assert.ok(existsSync(agentsPath), '旧版项目没有 agentsMd');
  console.log(`旧版项目 ${project.id} · 版本 ${version.id}`);
  return { projectId: project.id, versionId: version.id, agentsPath };
}

async function verifyCandidate(app, old) {
  const page = await waitForMain(app);
  assert.ok(page, '候选版主窗口未就绪');
  await setSize(app, 1440, 900);
  const panel = await openWorkbench(page);
  const select = panel.getByLabel('科研项目');
  await page.waitForFunction(
    (id) => {
      const element = document.querySelector('select[aria-label="科研项目"]');
      return element && [...element.options].some((option) => option.value === id);
    },
    old.projectId,
    { timeout: 30000 },
  );
  await select.selectOption(old.projectId);
  await panel.getByRole('button', { name: '规则', exact: true }).click();
  const governance = page.locator('.fw-governance').first();
  await governance.waitFor({ timeout: 30000 });
  const rulesText = (await governance.innerText()).replace(/\s+/g, ' ');
  assert.ok(rulesText.includes(marker), '候选版没有显示旧版项目约定');
  console.log('通过：旧版规则');

  await panel.getByRole('button', { name: '数据', exact: true }).click();
  await panel.getByRole('button', { name: '未纳入', exact: true }).click();
  const reviewNote = page.getByText('本版复核依据', { exact: false }).first();
  await reviewNote.waitFor({ timeout: 30000 });
  const reviewText = (await page.locator('.fw-review-note').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  assert.ok(reviewText.includes(reviewReason), '候选版没有显示旧版复核依据');
  console.log('通过：旧版复核');

  await panel.getByRole('button', { name: '版本', exact: true }).click();
  const versionText = (await panel.innerText()).replace(/\s+/g, ' ');
  assert.ok(versionText.includes(old.versionId), '候选版版本列表缺少旧版版本');
  console.log('通过：旧版版本列表');

  const view = await call(page, 'view', { id: old.projectId });
  assert.equal(view.project.policy.instructions, marker);
  assert.equal(view.review, reviewReason);
  assert.equal(view.version.id, old.versionId);
  console.log('通过：Host 历史数据');
  assert.ok(
    (await readFile(old.agentsPath, 'utf8')).includes(marker),
    '候选版没有保留旧版 agentsMd',
  );
  console.log('通过：agentsMd 保留');

  const reused = await call(page, 'reuse', {
    id: old.projectId,
    version: old.versionId,
    files: [
      {
        name: 'next.csv',
        data: Buffer.from('sample_id,group,value\nN01,A,5\nN02,B,7\nN03,C,9\n').toString(
          'base64',
        ),
      },
    ],
  });
  assert.notEqual(reused.project.id, old.projectId, '换数据复用没有创建新项目');
  assert.equal(reused.project.policy.instructions, marker, '换数据复用没有带上旧规则');
  assert.ok(reused.version?.id, '换数据复用没有生成版本');
  console.log('通过：换数据复用');

  const exportButton = panel
    .getByRole('button', { name: new RegExp('^正式导出 ' + old.versionId + '$') })
    .first();
  await exportButton.click();
  const status = page
    .locator('.fw-status')
    .filter({ hasText: '导出包含原始文件' })
    .first();
  await status.waitFor({ timeout: 120000 });
  const statusText = await status.innerText();
  const exportDir = statusText
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^[A-Za-z]:[\\/]/.test(line) || line.startsWith('/'));
  assert.ok(exportDir, '未找到导出目录：' + statusText);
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
  }
  console.log('通过：候选版导出' + (replay ? '与复算' : ''));
  await capture(app, page, 1440, 900, 'upgrade-1440x900.png');
}

async function main() {
  resolveDesktop();
  await rm(workspace, { recursive: true, force: true });
  const previous = resolvePrevious();
  const previousVersion = versionOf(previous);
  const candidate = await packCandidate();
  console.log(`旧版 ${previousVersion} · 候选版 ${pkg.version}`);
  await mkdir(home, { recursive: true });
  await mkdir(userData, { recursive: true });
  await mkdir(shots, { recursive: true });
  await initProfile();
  await install(previous, previousVersion);
  console.log('启动旧版 DSH 桌面…');
  let app = await launch();
  activePid = app.process().pid;
  let old;
  try {
    await hideWelcomeWindow(app);
    await skipWelcome(app);
    await assertWelcomeHidden(app);
    old = await seedOldProject(app);
  } finally {
    await closeDesktop(app);
    activePid = undefined;
  }
  await install(candidate, pkg.version);
  console.log('启动候选版 DSH 桌面…');
  app = await launch();
  activePid = app.process().pid;
  try {
    await hideWelcomeWindow(app);
    await skipWelcome(app);
    await assertWelcomeHidden(app);
    await verifyCandidate(app, old);
    console.log('\nDSH 桌面升级检查通过');
    console.log(`  旧版 ${previousVersion} → 候选版 ${pkg.version}`);
    console.log(`  隔离配置 ${home}`);
    console.log(`  截图 ${shots}`);
    console.log(
      '  覆盖：旧版规则、复核、版本、agentsMd、Host 历史、换数据复用、导出' +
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
  console.error('\nDSH 桌面升级检查失败：' + String(error?.stack ?? error));
  process.exitCode = 1;
}
