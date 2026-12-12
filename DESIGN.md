# 交互改图工作区

选中一个点，用户应当能在同一视野里核对原始位置、字段、绘图值和将要发给 Agent 的对象。图和证据并排，侧栏底部保留输入区。图上选中轮廓与输入区的对象名同步更新。

## 组件与布局

- 主栏和侧栏使用相同的导航高度。工作区宽度决定分栏和边距，侧栏高度只调整内部密度。紧凑窗口先收窄组间距，再让内容区滚动。外框负责圆角，表格和长文本在内部滚动。
- 原始记录保留文件名、工作表和位置。字段名与值按列对齐，绘图值使用浅底区分。直接展示记录，用上一个、下一个和序号跳转浏览多条来源。
- 图面保持白底。留白由图外容器提供，SVG 和点选区域共用坐标。样本配色取自作图配置，检查状态同时使用文字和界面色。脚本检查、未纳入记录复核与正式导出分别表达。
- 输入区从上到下显示选中对象、草稿、模型与发送操作。聚焦时整框高亮，草稿自动增高，Enter 换行，Ctrl 或 Command 加 Enter 发送。切换视图和提交失败保留草稿。

同一行的操作共享控件高度和中心线，图标按钮清除浏览器默认内边距。纯图标使用居中的 SVG，点形复用图表标记。发送快捷键只用文字提示，停止分析时隐藏。紧凑控件尺寸沿用原有的发送键和翻页键，由 `--dshfw-control-size` 统一管理。

## 样式来源

共享字体和圆角变量见 [styles.ts](src/client/styles.ts)。小型控件用 `--dshfw-radius-control`，按钮和内容组用 `--dshfw-radius-group`，独立面板和输入区用 `--dshfw-radius-panel`。正文优先使用 Segoe UI Variable Text 和思源黑体，代码使用等宽字体。研究工作区的 `--fw-gutter` 和 `--fw-inset` 见 [researchStyles.ts](src/client/researchStyles.ts)。

圆角和间距刻度参考 [bitcat](https://github.com/gqy20/bitcat/blob/HEAD/docs/DESIGN.md)，证据分组与阅读密度参考 [agent-dojo](https://github.com/gqy20/agent-dojo/blob/HEAD/DESIGN.md)，滚动与裁切参考 [duomei](https://github.com/gqy20/duomei/blob/HEAD/DESIGN.md)。

## 视觉验收

在 DSH 内用第九课示例点选 S03，核对 lesson9.csv 第 4 条的原值 15.0 与绘图值 15。检查左右导航对齐、分页和键盘焦点。窗口缩至 1152 × 720 时，短草稿与这条记录的全部字段应能同时看到。截图保留逻辑窗口大小，使用三倍设备像素密度直接输出 PNG，另取侧栏和输入区细节。
