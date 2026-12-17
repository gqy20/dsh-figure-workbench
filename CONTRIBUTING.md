# 开发与发布

使用 Node.js 24 和 package.json 指定的 pnpm 版本。在独立仓库根目录执行以下命令。统计测试还需要 uv。完整科研模式使用 Windows 和 Python 3.13。与 CI 对照时将环境变量 `UV_PYTHON` 设为 `3.13.6`，在工作区也可直接运行 `../check.ps1 -Plugin figure`。

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run release:notes
pnpm run release:check
```

`check` 依次运行类型检查、构建和测试。单独构建使用 `pnpm run build`。准备试装时运行 `pnpm run pack:check`，检查通过后会把安装包写入 `.pack/`。

默认约定来自 [AGENTS.md](AGENTS.md)，构建时由 Host 与客户端共同读取。变更时同步核对[使用手册](docs/DETAIL.md)、自定义任务和历史版本测试。设计与计划见 [DESIGN.md](docs/DESIGN.md) 和 [ROADMAP.md](docs/ROADMAP.md)，仅在仓库维护。

提交说明采用 `类型(范围): 说明`。变更包入口或运行资源时，同步核对 package.json 的 exports、files 和 DSH bundle 声明，并用生成的 tgz 在独立的桌面配置中试装。

## 绘图性能

运行 `pnpm run bench:layout` 测量合成数据的分组散点和边际直方图布局。构建后也可执行 `node scripts/bench-layout.mjs <旧版 figure.mjs 路径>`，先核对完整布局一致，再交替测量两版。结果不含 Python、网络、DOM 绘制与交互耗时。

运行 `pnpm run bench:interactions [次数]` 用第九课示例测量导入、留版、导出复算和 1 千／1 万点的几何耗时。Host 各步包含 uv 与 Python，`first` 列为冷启动，首次运行还会写入字节码缓存，中位数和 p95 取其后的重复操作。几何部分不含 DOM 渲染。

运行 `pnpm run bench:browser [宽x高,...] [截图目录]` 在无头 Chrome 或 Edge 中渲染真实客户端，测量导入到可点选、点选高亮、表格翻页和加入第四版的耗时。页面通过本机 Host 取数，耗时包含两帧绘制等待。找不到浏览器时设置 `DSHFW_BROWSER`。

原始记录表按 15 行分页，`tests/client-table.test.mjs` 用一万行确认 DOM 只保留表头和当前页。轻量留版剩余耗时主要是 matplotlib 导入与渲染；常驻 Python 工作进程会引入生命周期、隔离和取消复杂度，暂保留一次性 runner，不引入虚拟滚动。

## 本地试装

构建后在 DSH「插件 → 添加插件」中选择包含 `package.json` 的插件目录，或填入 `.pack/` 中安装包的绝对路径。首次试装使用独立的桌面配置，避免覆盖日常数据。

根 `index.js` 注册宿主路由。构建脚本生成 `host/`、`shared/` 和 `client.js`。检查安装包时应在干净的配置目录里运行 `node scripts/check-install.mjs <配置目录>`，确认入口与运行资源均可加载。安装检查还会确认随包手册和默认约定可用，并排除内部设计与计划文档。

比较两个解包或安装后的插件目录时，运行 `node scripts/check-upgrade.mjs <旧版包目录> <候选包目录>`。脚本用旧版建立脱敏项目，再由候选版读取历史规则和复核，执行导出复算与换数据复用。

## 真机桌面检查

真机脚本需要已安装 DSH Desktop，默认使用 `%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe` 和同目录的 `dsh.cmd`；也可设置 `DSHFW_DSH_EXE`、`DSHFW_DSH_CLI`。脚本只使用仓库内的 `tmp/desktop-check`、`tmp/desktop-upgrade` 隔离配置，不读写 `%USERPROFILE%\.dsh`。

```sh
pnpm run test:desktop
pnpm run test:desktop:upgrade -- --previous <0.5.0.tgz>
```

`test:desktop` 复用 `tmp/desktop-check` 的桌面配置，安装当前构建后打开真实右侧栏，回归示例导入、快速绘图、S03 来源与原始记录、记录分页、规则面板、Welch、样本标注、复核、导出和导出复算，并覆盖拖放高亮、取消拖放、释放导入和键盘选文件，保存 1440 × 900 与 1152 × 720 截图到 `tmp/desktop-check/screenshots`。首次运行会初始化配置；欢迎/登录窗口在 `BrowserWindow.show()` 处被拦截保持隐藏，再调用窗口自己的 `skip()` 进入工作区并关闭，脚本断言没有可见欢迎窗口。关闭时先 `app.close()`，超时才对测试进程树执行 `taskkill /T`，并只清理命令行包含隔离 `--user-data-dir` 的 DSH 进程。

`test:desktop:upgrade` 使用独立的 `tmp/desktop-upgrade`，先安装旧版包，通过真实 Host 建立带项目规则、版本、复核和 agentsMd 的项目，再安装候选包，核对规则、复核、版本、agentsMd、Host 历史、换数据复用、导出和复算。旧版包默认查找 `.pack/gqy20-dsh-figure-workbench-0.5.0.tgz` 或 `tmp/release-v050/registry-v050.tgz`，也可用 `--previous` 指定。该脚本每次重建自己的隔离目录。

真机检查依赖桌面会话，不放入 CI。自动检查不能替代人工验收；不同 DSH 版本和显示器缩放仍按[手动验收](#手动验收)核对。欢迎窗口的隐藏与 `dshWelcome.skip()` 绑定 DSH 0.3.0-rc.1 的实现，升级宿主后应重新确认。

## 故障与迁移演练

`tests/storage.test.mjs` 覆盖写入中断、双窗口冲突、保存失败回滚，以及把项目复制到另一 `DSH_HOME` 后重新读取规则、版本并执行导出复算。真实跨设备迁移仍需人工核对：用脱敏项目检查源文件哈希、规则、锁文件和运行环境，缺失依赖时确认缺项提示。

ENOSPC 实机演练需要一块接近写满的独立卷：把 `DSH_HOME` 指向该卷，导入、留版并导出，核对提示和最后一个完整版本的保留。写入中断和保存失败回滚已由 `tests/storage.test.mjs` 覆盖；实机演练主要确认操作系统和磁盘行为，不要在日常工作盘上操作。

## 手动验收

客户端状态回归可用 `pnpm run build:client` 后运行 `node --test tests/client-switching.test.mjs tests/client-comparison.test.mjs`。它模拟迟到的响应和版本对比；下面的步骤用于独立 DSH 配置中的实机验收。

- 按 [README 入门步骤](README.md#画出第一张图) 用 uv 运行示例，核对 S03 的位置、未纳入记录、版本对比和导出复算。
- 在旧项目加载对比时切换到另一项目，再切换会话。核对图、来源选择、过程提示和对话关联均对应当前画布。切换失败时确认原项目的选择仍在，焦点回到项目选择器。
- 选中 S03 后打开另一版本，核对该点按原始记录保留。试算 S03 后点「回到原版」，确认 v1 恢复、试算版留在历史中。切到分析记录再回到「版本」，对比应恢复。
- 在 1440 × 900 和 1152 × 720 窗口中，检查点选前后工具位置、左右导航高度和图形边界。多选后定位原表，翻页后再次定位。切换转换结果和未纳入记录，检查复核入口、试算对比和跨版本联动。连续试算后依次对比二、三、四版，核对记录差异、放大还原、移出及重新添加版本。
- 在 Windows 完整科研模式下，检查 Agent 只提交脚本和依赖草案，继续对话修订后仍须确认才执行。核对版本保存的依赖锁和运行环境。
- 在同一项目中从普通散点图继续做 Welch 检验，核对点选、标注拖动、版本和原生会话引用。用 [lesson9 和 demo-b](docs/grouped-statistics.md) 分别验证缺少证据时退回、有记录时可以复核导出。检查归档的统计脚本、输入和重绘结果。

## 发布

日常变化先写入 [CHANGELOG.md](CHANGELOG.md) 的 `## [Unreleased]`。更新包版本时为对应条目建立 `## [X.Y.Z]` 小节并运行 `pnpm run release:notes`。`pnpm run release:check` 在本机核对包版本、更新日志、分发标签、双平台工作流和兼容性记录；它不替代 GitHub Actions 的 Check and release 工作流，也不替代 preview、beta、rc 和正式版的渠道演练。正式发布时补上发布日期。只有正式版使用 latest。preview、beta、rc 分别使用 preview、beta、next，GitHub 标为预发布。

Linux 和 Windows 都运行检查。完整科研模式的 AppContainer 测试在 Windows 执行。Linux 生成并试装唯一的发布包，两个平台均通过后才会发布。发布后比对 npm 分发标签、GitHub 正文、附件 SHA-256 和 npm 包。失败重试前先检查已有版本及其完整性。

npm 的 Trusted publishing 需绑定仓库 `gqy20/dsh-figure-workbench` 和工作流 `release.yml`。更新 `package.json` 版本并合入 `main` 后，在该提交上创建并推送对应的 `vX.Y.Z` 标签。GitHub Actions 校验标签、构建、测试并试装，再将同一份 `.tgz` 发布到 npm、GitHub Release 和 GitHub Packages。Release 附带 `SHA256SUMS`，两个注册表沿用相同的分发标签。

GitHub Packages 使用独立任务和带 `packages: write` 权限的 `GITHUB_TOKEN`。重跑时若该版本已存在，须通过 SHA-512 比对才能跳过。若任务报权限错误，在包设置的 **Manage Actions access** 中核对本仓库的写权限。
