// Local release readiness check. It validates the version, changelog entry,
// dist-tag, workflow matrix and compatibility record; it does not publish and
// does not replace the GitHub Actions run or a channel rehearsal.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { channel } from './release-channel.mjs';
import { entry, releaseNotes } from './release-notes.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (name) => readFile(join(root, name), 'utf8');
const pkg = JSON.parse(await read('package.json'));
const changelog = await read('CHANGELOG.md');
const workflow = await read('.github/workflows/release.yml');
const compatibility = await read('docs/COMPATIBILITY.md');
const tag = 'v' + pkg.version;

assert.equal(channel(pkg.version, tag), 'latest', '当前版本不是正式版渠道');
assert.ok(entry(changelog, pkg.version).length > 0, '更新日志缺少当前版本');
const notes = releaseNotes(changelog, pkg, tag);
assert.ok(notes.includes(pkg.name) && notes.includes(tag), '发行说明缺少包名或标签');
for (const text of [
  'ubuntu-latest',
  'windows-latest',
  'pnpm run check',
  'check-install.mjs',
  'sha256sum',
  'release-channel.mjs',
  'release-notes.mjs',
  'curl --silent --show-error --retry 3',
  'packages: write',
  'registry-url: https://npm.pkg.github.com',
]) {
  assert.ok(workflow.includes(text), '发布工作流缺少：' + text);
}
assert.ok(compatibility.includes(pkg.version), '兼容性记录缺少当前插件版本');
console.log(`发布配置检查通过：${pkg.name}@${pkg.version} · ${channel(pkg.version, tag)}`);
