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

根 `index.js` 注册宿主路由。构建脚本生成 `host/`、`shared/` 和 `client.js`，其中 `host/portable/` 包含内置运行器和 WebAssembly 资源。检查安装包时应在干净的配置目录里运行 `node scripts/check-install.mjs <配置目录>`，确认入口与运行资源均可加载。界面规范见 [DESIGN.md](DESIGN.md)。

## 手动验收

- 在找不到 uv 和 Python 的环境里，按 [README 入门步骤](README.md#画出第一张图)完成内置分析。核对 S03 的位置、未纳入记录、版本对比和离线复算。
- 在 1440 × 900 和 1152 × 720 窗口中，检查点选前后工具位置、左右导航高度和图形边界。多选后定位原表，翻页后再次定位。切换转换结果和未纳入记录，检查复核入口、试算对比和跨版本联动。连续试算后依次对比二、三、四版，核对记录差异、放大还原、移出及重新添加版本。
- 在 Windows 完整科研模式下，检查 Agent 只提交脚本和依赖草案，继续对话修订后仍须确认才执行。核对版本保存的依赖锁和运行环境。
- 分组统计用 [lesson9 和 demo-b](docs/grouped-statistics.md) 分别验证退回和通过。打开旧版和切换项目时核对回执、导出文件及证据归属。缺失快照的历史记录应显示来源未记录。
- 先预览外观修改，再查看绘图脚本。归档脚本与未保存的预览应分开显示。过程栏只显示近期事件，版本回执仍应能读取更早的导出事件。

## 发布

npm 的 Trusted publishing 需绑定仓库 `gqy20/dsh-figure-workbench` 和工作流 `release.yml`。更新 `package.json` 版本并合入 `main` 后，在该提交上创建并推送对应的 `vX.Y.Z` 标签。GitHub Actions 校验标签、构建、测试并试装，再将同一份 `.tgz` 发布到 npm 和 GitHub Release。Release 附带 `SHA256SUMS`。
