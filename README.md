<p align="center">
  <img src="./icon.svg" width="76" height="76" alt="交互改图插件图标">
</p>

<h1 align="center">交互改图</h1>

<p align="center">
  在 <strong>DeepSeek Harness</strong> 里用对话清洗数据、绘图。点选图形追溯原始记录，同时比较最多四个版本。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@gqy20/dsh-figure-workbench"><img src="https://img.shields.io/npm/v/%40gqy20%2Fdsh-figure-workbench?style=flat&amp;logo=npm&amp;logoColor=white&amp;label=npm&amp;color=2563eb" alt="npm 最新版本"></a>
  <a href="https://github.com/gqy20/dsh-figure-workbench/releases/latest"><img src="https://img.shields.io/badge/GitHub-Releases-0f766e?style=flat&amp;logo=github&amp;logoColor=white" alt="从 GitHub 下载插件"></a>
</p>

<p align="center">
  <a href="#安装">安装</a> ·
  <a href="#画出第一张图">画出第一张图</a> ·
  <a href="#用自己的数据">用自己的数据</a> ·
  <a href="#导出与分享">导出与分享</a>
</p>

## 安装

在 DSH 桌面端打开 **插件 → 添加插件**，选择 **npm 官方源**，粘贴以下包名并启用。

```text
@gqy20/dsh-figure-workbench
```

安装后，在左侧栏打开 **交互改图**。

也可以从 [GitHub Releases](https://github.com/gqy20/dsh-figure-workbench/releases/latest) 下载 `.tgz`，在「添加插件」中填入安装包的本地完整路径。

## 画出第一张图

1. **打开示例。** 在首页点「试用第九课数据」。进入工作区后，左边是原始表格，右边是对话。
2. **告诉 Agent 想画什么。** 配好 DSH 默认模型后，在右下角输入下面的要求，按 Ctrl + Enter 发送。macOS 用 ⌘ + Enter。

   > 以记录序号为横轴、value 为纵轴，按 group 着色画散点图。跳过空值和非数值，分别记下原因。保留其他点并保存版本。

   没有模型或不想发送数据时，直接点「数据 → 本地快速绘图」。示例在没有 Python 和 uv 的机器上也能跑。下图使用这条本地路径，24 条记录里有 22 条画成了点。

3. **找到原始记录。** 点击左上方最高的蓝点。右侧「数据溯源」显示样本 **S03**、组别 **A**、测量值 **15.0**。点「定位原表」可回到 CSV 第 4 行（含表头）。

![选中 A 组的最高点后，右侧显示 lesson9.csv 第 4 行的原始记录 S03 和绘图值](docs/images/trace.png)

### 如果暂时去掉这个点呢？

选中 S03，点 **排除试算**，填写试算依据，再点 **试算并对比**。左边的新版本有 21 个点，右边的原版仍有 22 个点。两张图的坐标范围会各自调整，比较时请留意刻度。

![左图 v2 暂时排除了 S03，右图 v1 保留原始结果](docs/images/compare.png)

这次试算中，A 组均值从 **10.63** 降到 **9.90**。想自己算一遍，可以按[手册里的分组示例](docs/DETAIL.md#用对话按组求均值)操作。试算不会改动原表，打开「版本」中的 **v1** 就能从原版继续。

### 同时核对三版或四版

在「版本」中点另一版的「比较」，再用「添加版本」选第三版或第四版。当前版固定在左上角。点放大镜单独看图，点「返回总览」恢复排列。「移出对比」保留原版本。

![对比四个版本，按同一条原始记录联动选中](docs/images/four.png)

在「指标对比」里核对纳入数量、汇总值和排除依据。点「纳入差异」里的数量就能定位相关对象。也可以在对话里问“这几版分别少了哪些记录，为什么？”。

## 用自己的数据

拖入一份或多份表格。内置模式支持 UTF-8 编码的 CSV、TSV、JSON 对象数组和 JSONL。先在「数据」核对列名、单位和缺失值，再告诉 Agent 你的分析目标。可指定散点图、折线图、柱状图或热力图。「分析记录」保留当前版本的处理结果和只读代码。

| 我想做什么 | 在哪里操作 |
| --- | --- |
| 改标题、轴名或颜色 | 点击标题、坐标轴名称或图例，在「属性」中修改后运行并留版。 |
| 查看一个柱子用了哪些记录 | 点柱体，在「数据溯源」中逐条切换来源。排除整根柱子会排除它的全部来源。 |
| 同时选择多个点 | 按住 `Shift` 逐个点击，或切到「框选」后拖动。按 `Esc` 取消选择。 |
| 读取 Excel 工作簿 | 安装 [uv](https://docs.astral.sh/uv/getting-started/installation/) 并重启 DSH，或将各工作表另存为 CSV。 |
| 用 NumPy 等库批量分析 | 在 Windows 上安装 uv，在对话中说明要用的库。Agent 提交方案后，可继续对话修订，核对依赖后再确认运行。 |
| 做分组散点图和 Welch 检验 | 打开顶栏「分组统计」。需要本机 Python 3 或 uv。[查看分组统计指南](docs/grouped-statistics.md) |

**想让 Agent 帮你改图？** 配好 DSH 默认模型后，在右下角输入要求，按 `Ctrl + Enter`（macOS 用 `⌘ + Enter`）发送。用上面的示例试试这条指令。

> 按 group 分组，计算每组 value 的均值，画成柱状图。保留空值和非数值的原始记录，分别说明未纳入的原因。

模型可以读取项目字段和所需样本。处理敏感数据前请确认能否发送给模型，也可以在导入后使用「本地快速绘图」。

## 导出与分享

有未纳入的记录时，点击图下的核对入口（示例中为 **核对 2 条未纳入记录**），逐项核实，填写原因和出处，点 **记录本版复核依据**。然后点击右上角的 **正式导出**。

- **只分享图片**时，取导出目录中的 `figure.svg`。
- **交给同事复算**时，保留完整目录，按其中的 `README.txt` 操作。**目录含原始数据和复核记录**，发送前请检查敏感信息。

## 更多帮助

- [使用手册](docs/DETAIL.md) · 输入格式、运行环境、项目规则、导出与复算
- [反馈问题](https://github.com/gqy20/dsh-figure-workbench/issues) · 请附插件版本、操作步骤和脱敏截图
- [开发与贡献](CONTRIBUTING.md) · 本地构建、测试和发布
