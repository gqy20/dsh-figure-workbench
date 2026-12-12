# 开发与发布

使用 Node.js 24 和 package.json 指定的 pnpm 版本。在独立仓库根目录执行以下命令。统计测试还需要 uv 和 Python。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm pack --pack-destination .pack
```

提交说明采用 `类型(范围): 说明`。变更包入口或运行资源时，同步核对 package.json 的 exports、files 和 DSH bundle 声明，并用生成的 tgz 在独立的桌面配置中试装。

## 本地试装

构建后在 DSH「插件 → 添加插件」中选择包含 `package.json` 的插件目录，或填入 `.pack/` 中安装包的绝对路径。首次试装使用独立的桌面配置，避免覆盖日常数据。

根 `index.js` 注册宿主路由。构建脚本生成 `host/`、`shared/` 和 `client.js`。检查安装包时应在干净的配置目录里运行 `node scripts/check-install.mjs <配置目录>`，确认入口与运行资源均可加载。界面规范见 [DESIGN.md](DESIGN.md)。

## 手动验收

- 按 [README 入门步骤](README.md#画出第一张图) 用 uv 运行示例，核对 S03 的位置、未纳入记录、版本对比和导出复算。
- 在 1440 × 900 和 1152 × 720 窗口中，检查点选前后工具位置、左右导航高度和图形边界。多选后定位原表，翻页后再次定位。切换转换结果和未纳入记录，检查复核入口、试算对比和跨版本联动。连续试算后依次对比二、三、四版，核对记录差异、放大还原、移出及重新添加版本。
- 在 Windows 完整科研模式下，检查 Agent 只提交脚本和依赖草案，继续对话修订后仍须确认才执行。核对版本保存的依赖锁和运行环境。
- 在同一项目中从普通散点图继续做 Welch 检验，核对点选、标注拖动、版本和原生会话引用。用 [lesson9 和 demo-b](docs/grouped-statistics.md) 分别验证缺少证据时退回、有记录时可以复核导出。检查归档的统计脚本、输入和重绘结果。

## 发布

npm 的 Trusted publishing 需绑定仓库 `gqy20/dsh-figure-workbench` 和工作流 `release.yml`。更新 `package.json` 版本并合入 `main` 后，在该提交上创建并推送对应的 `vX.Y.Z` 标签。GitHub Actions 校验标签、构建、测试并试装，再将同一份 `.tgz` 发布到 npm 和 GitHub Release。Release 附带 `SHA256SUMS`。
