# 交互改图 · dsh-figure-workbench

DeepSeek Harness 的独立前端插件。左侧面板「交互改图」打开完整工作区：导入分组 CSV，点选样本或图例，拖动标签、换点形、加标注，排除样本后立即真算并排比较，超出常规参数的改动走受限声明式绘图脚本，最后按项目证据守卫导出可核对的 SVG、清单与统计回执。

- 插件类型：Harness 桌面插件（Host 路由 + 浏览器面板）
- 入口：侧栏「交互改图」→ `main` 面板
- 版本：见 `package.json` 的 `version`
- 仅浅色工作区；宿主题切到深色时插件仍是浅色
- 不执行模型输出的任意 JavaScript / Python，只解释受限 JSON 声明

## 安装

要求：DeepSeek Harness 桌面版（本插件在 58043 Web 运行时验证构建）、[uv](https://docs.astral.sh/uv/)、本机 Python 3.10+（由 `uv run` 调用）。

在 DeepSeek Harness 桌面端打开「插件 → 添加插件」，选择 npm 官方源，输入 `@gqy20/dsh-figure-workbench` 并启用。

从 [GitHub Releases](https://github.com/gqy20/dsh-figure-workbench/releases/latest) 下载附件中的 `.tgz`，在 DSH 桌面端「插件 → 添加插件」填入文件的本地绝对路径并启用。首次使用可选择内置第九课数据。

开发者本地目录安装

1. 在插件目录执行 `pnpm install --frozen-lockfile`、`pnpm run build`，产物为 `client.js` 与 `host/host.mjs`。
2. 打开 **设置 → 插件 → 添加插件**，选择本目录（包含 `package.json`）。
3. 新建会话，左侧出现「交互改图」。

方式二：安装包

```bash
pnpm run build
pnpm pack
```

把生成的 `gqy20-dsh-figure-workbench-<版本>.tgz` 交给插件管理器安装。包内包含 `index.js`、`client.js`、`host/`、`shared/`、`python/`、`src/shared/figure.ts`、`locale/`、`icon.svg`、`docs/`、`README.md`、`examples/`、`projects/`。

## 使用

1. **导入**：点「导入 CSV」。选择文件后自动读取表头、有效样本与坏记录；再确认列映射（样本编号 / 分组 / 数值）、组配色与主要比较。可选「任务 JSON」一次带入 `mapping`、`groupOrder`、`primaryPair`、`groupColors`、`requirements`、`evidence`、`agentsMd`。每个样本的证据行可在导入时编辑，之后也能在设置里改。
2. **点选**：点图中样本，在「指令」查看编号、分组和数值。点图例或编辑区的分组名可以换点形。指令会自动带上已选对象；显式写出的样本优先于旧选择，样本编号按完整标识匹配（`S100` 不会被当成 `S1`）。
3. **外观**：点形按钮（圆点 / 空心三角 / 方形 / 菱形）、标注、拖动标签、`Alt` + 方向键微调。预览累积，点「保存版本」只新增一个外观版本。
4. **排除**：选中样本后说「看看去掉它会怎样」，或点「排除并重算」。立即用 `uv run` 重算，生成独立分支，原版并排显示，共用坐标尺度，各自显示 n 与该版本主要比较的 p。
5. **脚本**：说「给每组加一幅边际分布」等超出常规参数的请求。模型生成受限声明式脚本，工作台校验后渲染真实预览并给出代码差异；「保留」写入版本历史，「放弃」回到原版。没有配置模型时如实说明，常规动作仍可直接控件完成。
6. **继续旧版**：在「版本」里打开任意旧版继续修改；新版本记录父版本，原分支保留。
7. **导出**：导出当前选中版本。守卫核对当前原表文件 SHA-256、该版样本清单、统计回执、剔除清单（按规范化集合比较，支持倒序连续剔除）以及项目预配的样本设备故障证据。缺依据即退回并只给一条中文提示；通过后写出：
   - `figure.svg`：与预览同一套几何、配色和 n/p，点和边际分布带 `data-*` 属性便于核对
   - `manifest.json`：项目、版本、数据 SHA、纳入/剔除清单、守卫检查、规则快照、证据快照、文件哈希
   - `receipt.json`：该版统计回执（输入哈希、分组统计、两两 Welch、坏记录、剔除清单）
   - `samples.csv`：逐样本 `included / excluded` 标记

### 保存版本与复现

从 0.1.6 起，保存版本时冻结正式 SVG、绘图输入、分组配色、Python 绘图脚本及 uv 锁文件、TypeScript 源码与可运行的渲染器。修改设置里的配色并保存，会从选中版本派生外观版。每次正式导出仍按当前规则复核原表与证据。

在导出目录内可以运行以下命令。

- `node replay.mjs` 使用随附渲染器重出 `replayed.svg`，并与保存时的 SVG 核对 SHA-256。
- `uv run --locked plot.py` 使用 Python 3.11+ 和锁定的 Matplotlib 依赖生成 `figure-vN.svg`。该图由 Python 独立绘制，字体与操作系统会影响排版。
- 新统计回执会附上当时的 `figure_stats.py` 和统计请求。将 SHA-256 与回执相符的原表放到导出目录并命名为 `source.csv`，运行 `uv run python figure_stats.py --request stats-request.json` 可重算。项目原表副本路径见项目快照。

`manifest.json` 的 `plugin.version` 是导出器版本，`reproduction.rendererVersion` 是该图的渲染器版本。新归档标记为 `archived`；旧工作版用当前插件重新导出时标记为 `legacy-reconstructed`。文件摘要列在 `files` 中；运行环境见 `environment.json`。未记录原始统计源码的历史回执可继续读取。

## 图下回执

图面下方常驻一条绑定当前项目与当前版本的简洁回执。它由该版本自己的记录推导，不写死样本、来源或计数。

- **重算**：显示 `已重算 v1→v2 · 纳入 22→21 · 原版保留`；点「统计回执」打开这次真实运行的分组统计、两两 Welch、样本清单与坏记录。
- **正式退回**：第二行直接给出缺少哪个样本的哪种记录，点「剔除规则」打开当前项目的专题 rules；不重复弹出同一原因。
- **放行**：只有 `export.files-written` 事件也真实落盘后才显示 `导出通过 · 证据来源 QC-T05 · 纳入 22`。点「导出文件」可打开这一次的 SVG、清单、回执与样本表。
- **历史**：守卫与文件事件用同一个 `exportAttemptId` 精确配对；旧事件没有该 id 时退回按时间配对。旧导出没有证据快照时显示“证据来源未记录”，打开文件时改读该次文件夹里的 `manifest.json` 的 `evidence`；仍缺失就降级，绝不用当前项目配置冒充当时情况。
- **版本与项目隔离**：回执事件按版本读取完整日志，不受过程栏“最近 120 条”的限制；切项目、打开旧版本都只看到各自的记录。

## 绘图脚本

图旁「绘图脚本」随时可打开当前保存版本：

- **版本脚本**：该版本的完整 `scriptText`，声明式 JSON，标明项目 id、版本 id 与版本类型，可复制。未保存的外观改动单独标为“预览（未保存）”，与已保存 JSON 分区显示，不混在一起。
- **绘图实现**：随包通用 `src/shared/figure.ts`（坐标、图元、SVG 渲染）原文，只读。
- **统计脚本**：随包通用 `python/figure_stats.py`（Welch）原文，只读。

Host 只允许这两个固定文件名，不接受调用方路径，不执行读到的代码。它们属于插件通用源码，不是某个版本的导出物；不提供“一键导出自包含 Python 作图脚本”。模型脚本预览的差异、放弃与保留流程保持不变。

## 图形范围

只提供两种图形：

1. 分组散点图：按组排布样本点，支持点形、标注、标签偏移与排除分支比较。
2. 逐组边际直方图：右侧按组分别分箱，保留组标识与配色，共用同一数值范围，读法为计数或密度。

`python/figure_stats.py` 只做统计（分组汇总与 Welch），不做作图；`src/shared/figure.ts` 只描述上述两种图的几何与渲染，不生成新的图型。声明式脚本不能创造图型，只能调用既有外观字段与边际分布声明。

## 针对性验收

1. 全样本打开 `lesson9`，排除 S03：图下应出现 `已重算 v1→v2 · 纳入 22→21 · 原版保留`；点「统计回执」核对 A–B 从 0.0929 变为 0.0002、纳入与排除清单逐项一致。
2. 对含 S03 的这一版点导出：回执第二行只出现一次 `S03 缺少设备故障记录：…`，点「剔除规则」应打开当前项目 rules；不应再弹出重复成功/退回提示。
3. 打开 `demo-b`，排除有记录的 R04 并导出：回执应显示 `导出通过 · 证据来源 … · 纳入 22`；点「导出文件」逐个打开实物，并核对 `manifest.json` 的 `evidence` 与故障记录一致，`plugin.version` 与已安装的包一致。
4. 关闭后重开、或从版本列表打开旧版：回执、统计回执与导出文件只属于该版本；切到另一个项目不出现前一项目的任何事件。
5. 日志很多时装载旧版本：该版本更早的守卫/文件事件仍能显示；过程栏只显示最近 120 条不影响回执。
6. 打开「绘图脚本」：默认显示当前版本 JSON；切到「绘图实现」「统计脚本」应看到随包源码原文，复制按钮复制当前所选内容；有未保存外观时出现独立“预览（未保存）”分区。
7. 旧导出没有证据快照：显示“证据来源未记录”；打开「导出文件」后若该次 manifest 有 `evidence`，显示当时来源；否则保持降级，不显示当前配置。

## 统计

`python/figure_stats.py` 仅用 Python 标准库，由宿主以 `uv run --no-cache python` 调用；宿主只写一个 JSON 请求文件，不拼命令、不执行模型代码。

- 任意列名、任意分组、任意样本编号
- 坏记录：空编号、空分组、空值、非数字、重复编号、未知分组；跳过并回执
- 双侧 Welch t 检验（正则化不完全贝塔函数）；先按两组共同尺度标准化，再做 Welch–Satterthwaite 自由度，单位整体缩放不改变 p
- 两组都严格为常数时标准误为 0：报告原因，p 记为不可计算，不输出 0/1 的伪结果
- 主要比较支持反向配置（如 `B,A`），n 与 p 按配置方向给出
- 原表只读：导入后复制字节并记录 SHA-256；每次重算和导出都复核

课堂合成数据（`examples/lesson9.csv`）基线：全样本 A–B 双侧 p = 0.0929；排除 S03 后 p = 0.0002。

## 模型

- 宿主从环境读取 `QIANWEN_API_KEY` 或 `DASHSCOPE_API_KEY`（可选 `FIGURE_WORKBENCH_MODEL`、`FIGURE_WORKBENCH_MODEL_URL`）
- 默认模型 `qwen3.8-max`，OpenAI 兼容地址 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions`
- 只发送：作图指令、已选对象标识、分组名、数值列名、当前声明式脚本。不下发数据值，不返回或写入密钥
- 返回只允许 `markers` / `labels` / `annotations` / `marginals`，字段白名单 + 数值范围校验；拒绝增删样本或任何代码
- 未配置凭据或调用失败时返回明确原因；界面保留直接控件

## 导出守卫

严格模式要求被剔除样本具备项目配置的设备故障证据（默认字段：设备、故障、来源、记录时间）。检查项：

1. 该版有有效样本
2. 回执存在
3. 当前原表文件 SHA-256 与项目记录、回执一致
4. 回执样本清单与版本一致
5. 剔除清单按集合一致
6. 样本都来自该原表
7. 每个被剔除样本的证据完整
8. 绘图状态与项目分组一致

任一失败只退回一次，并给出样本级中文原因与对应规则 id；探索结果保留。

## 项目与持久化

数据保存在 `$DSH_HOME/figure-workbench/`：

```
meta.json
projects/<projectId>/
  project.json        映射、组配置、主要比较、证据、原表 SHA
  AGENTS.md           当前项目约定（设置里逐字显示）
  definitions.json    专题 rules 与 hooks
  source/<sha>-x.csv  原表副本（只读）
  versions/vN.json    父版本、样本清单、脚本、回执 id
  receipts/r-*.json   统计回执
  logs/runs.jsonl     过程日志（实际发生的运行；回执按版本读取完整记录）
  archives/<sha>.json 保存版本时冻结的脚本、环境记录、绘图输入及 SVG
  exports/<导出批次>/ 本次导出文件与 manifest（含当时的规则检查和剔除依据）
```

切换项目只读取该项目目录，版本、证据与日志不会串。内置两份材料：第九课合成数据（`lesson9`）与列名、组名、样本编号都不同的第二套演示（`demo-b`，含已记录的 R04 设备故障证据，可走通导出放行）。

## 构建与测试

```bash
pnpm install --frozen-lockfile
pnpm run build      # tsc --noEmit + esbuild（host/shared/client）
pnpm test           # 43 项：入口、客户端包装、图形、守卫、回执、Python 统计、端到端
pnpm pack           # 安装包
```

`host/host.mjs`、`shared/figure.mjs`、`shared/receipt.mjs`、`client.js` 是构建产物；根 `index.js` 是薄 ESM，导入 `./host/host.mjs` 并只注册 Host 路由。构建脚本会创建 `host/` 与 `shared/`，clean checkout 可直接构建。

## 设置与过程

设置明确显示当前项目的 `AGENTS.md`、专题 rules、hooks 定义，以及项目配置、组配色、主要比较、证据字段与逐样本证据。过程标签是实际运行日志：导入、重算、排除、保存、脚本预览、导出守卫；每条带规则快照、定义文件和 hook id，并可直接定位到 hooks 定义。

## 限制

- 只支持 CSV（UTF-8 / UTF-8 BOM）
- 边际分布只支持右侧、按组、同一数值范围、`count` / `density` 两种读法
- 不提供任意代码执行；模型输出只能是受限 JSON
- 插件工作区固定浅色（按产品规范）

## 发布新版本

维护者在 npm 包的 Settings → Trusted publishing 中授权 GitHub Actions，仓库为 `gqy20/dsh-figure-workbench`，工作流文件为 `release.yml`，允许 `npm publish`。首次关联需要包维护者权限。

更新 `package.json` 的版本并合入 `main`，在该提交上创建并推送同版本的 `vX.Y.Z` 标签。Actions 会构建、测试并安装检查打好的包，再将同一个 `.tgz` 发布到 npm 和 GitHub Release。Release 附带 SHA256SUMS。
