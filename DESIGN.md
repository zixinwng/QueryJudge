---
version: alpha
name: QueryJudge (QJ) Design System
description: "QueryJudge 的界面设计契约：面向搜索相关性评估的双主题、高信息密度工作台。以共享 SearchLab UI Kit 为唯一 token 基座，强调证据可追溯、状态语义清晰、标注与仲裁的连续操作效率，以及设置/门禁/报表页的工程化秩序。"
license: "Internal project documentation. Token values mirror packages/web/src/ui-kit/tokens.css and packages/web/src/ui/tokens.css; keep them in sync."
colors:
  accent-light: "#2563EB"
  accent-dark: "#60A5FA"
  accent-fill: "#2563EB"
  accent-fill-hover-light: "#1D4ED8"
  accent-fill-hover-dark: "#1D4ED8"
  accent-soft-light: "rgba(37, 99, 235, 0.08)"
  accent-soft-dark: "rgba(96, 165, 250, 0.14)"
  canvas-light: "#F7F8FA"
  canvas-dark: "#0B0D11"
  surface-light: "#FFFFFF"
  surface-dark: "#12151B"
  surface-raised-light: "#F1F3F6"
  surface-raised-dark: "#191D26"
  surface-hover-light: "#E8ECF2"
  surface-hover-dark: "#222733"
  hairline-light: "#E2E6EC"
  hairline-dark: "#242936"
  hairline-strong-light: "#CBD2DC"
  hairline-strong-dark: "#343B4D"
  ink-light: "#0F172A"
  ink-dark: "#F8FAFC"
  ink-muted-light: "#475569"
  ink-muted-dark: "#94A3B8"
  ink-faint-light: "#5D6B7E"
  ink-faint-dark: "#8896AB"
  success-light: "#15803D"
  success-dark: "#34D399"
  warning-light: "#EA580C"
  warning-dark: "#FBBF24"
  danger-light: "#DC2626"
  danger-dark: "#FB7185"
  info-light: "#64748B"
  info-dark: "#94A3B8"
  grade-0-light: "#475569"
  grade-0-dark: "#94A3B8"
  grade-1-light: "#DC2626"
  grade-1-dark: "#FB923C"
  grade-2-light: "#0369A1"
  grade-2-dark: "#FACC15"
  grade-3-light: "#15803D"
  grade-3-dark: "#34D399"
typography:
  fontSans: '"Inter", system-ui, -apple-system, "PingFang SC", sans-serif'
  fontMono: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
  page-title:
    fontFamily: Inter
    fontWeight: 600
    lineHeight: 1.25
  section-title:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  compact:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  caption:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
  micro:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: 500
    lineHeight: 1.3
  mono:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  full: 9999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "6": 24px
  "8": 32px
  "12": 48px
components:
  button-primary:
    backgroundColor: "{colors.accent-fill}"
    textColor: "#FFFFFF"
    rounded: "{rounded.sm}"
    padding: 8px 14px
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.sm}"
    padding: 8px 14px
  button-danger:
    backgroundColor: "var(--danger-fill)"
    textColor: "var(--on-danger)"
    rounded: "{rounded.sm}"
    padding: 8px 14px
  text-input:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    rounded: "{rounded.sm}"
    padding: 8px 12px
  data-table:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    rounded: "{rounded.sm}"
  status-badge:
    backgroundColor: "var(--info-soft)"
    textColor: "var(--info-on-tint)"
    rounded: "{rounded.full}"
    padding: 2px 8px
  grade-badge:
    backgroundColor: "var(--accent-soft)"
    textColor: "var(--accent-on-tint)"
    rounded: "{rounded.full}"
    padding: 2px 8px
  metric-tile:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    rounded: "{rounded.md}"
    padding: 16px
  dialog:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    rounded: "{rounded.md}"
    padding: 24px
  keycap:
    backgroundColor: "var(--surface-raised)"
    textColor: "var(--text-muted)"
    rounded: "{rounded.xs}"
    padding: 1px 6px
---

# QueryJudge Design System

> **用语**：本文档是 QueryJudge（QJ）新页面与改版的设计契约。实现时以 `packages/web/src/ui-kit/tokens.css`（共享基座，禁止直接修改）与 `packages/web/src/ui/tokens.css`（QJ 覆盖）中的真实 token 为准；若本文与实现值冲突，以源码 token 为准并回来更新本文档。

## 1. 产品定位与气质

QueryJudge 是搜索/推荐团队的相关性评估工作台：把「双盲双评、盲仲裁、黄金题质控、LLM 评分员与级联校准、离线回归门禁」产品化。用户不是来浏览内容，而是来**领题、判分、对账、查证据、下结论**。

设计气质应当是：**冷静、精确、可审计、低噪音**。界面像一份可信的测量仪器，而不是营销落地页。

### 四条不可妥协的原则

1. **证据优先**：数字必须带口径（nDCG@10、κ、ECE、Token 节省率）与来源；判定、状态、时间、操作者都可追溯。不要用漂亮图表遮盖统计口径。
2. **密度可控**：工作台以表格、列表、指标卡和任务区为主角；用层级、留白和细边线组织信息，不靠大圆角、重阴影和装饰色块。
3. **颜色即语义**：品牌蓝只服务于主操作、当前导航、链接与焦点；相关性等级 `grade-0..3` 与状态色 `success/warning/danger/info` 各自专用，不能拿来装饰或互换。
4. **双主题等价**：`html.dark` 是默认首屏（无存储时启用），light 完整可用；两套主题的信息层级、对比度和状态区分必须等价，不可出现「暗色好看、亮色将就」。

### 五条协作气质

- **主操作唯一**：每个视图/卡片/表单区至多一个 accent 填充主按钮，其余用 secondary / text / danger。
- **先边框后阴影**：层级由 surface 阶梯（`bg → surface → surface-raised → surface-hover`）+ 1px `line` 表达；阴影只留给浮层与弹窗。
- **键盘是工作流的一部分**：标注、仲裁、筛选和弹窗必须可纯键盘完成；`focus` 态永远清晰可见。
- **中文优先、术语稳定**：默认 `zh-CN`，产品术语（轮次、仲裁、级联、黄金题、门禁）与 i18n 文案保持一致；动作按钮用具体动词，不用含糊的「确定」。
- **共享基座优先**：优先复用 `ui/primitives` 与 `ui/patterns`（`AppButton`、`AppDialog`、`AppForm*`、`DataTable`、`FilterBar`、`PageHeader`、`MetricTile`、`GradeBadge`、`StatusBadge`、`TaskShell`、`EmptyState`、`ErrorState`、`AppSkeleton`）。不直接改 `ui-kit/`。

## 2. 参考来源与取舍

本设计语言从 VoltAgent `awesome-design-md` 的四份品牌分析中**只抽取结构与行为规则**，不复制品牌色、专有字体或营销视觉：

| 参考 | 借鉴到 QJ 的部分 | 明确不照搬 |
| --- | --- | --- |
| **Linear** | surface 阶梯替代阴影；1px hairline 分隔；accent 稀缺使用；紧凑而克制的列表/导航层级；6–8px 圆角 | `#010102` 近纯黑画布、薰衣草品牌色、营销截图墙、大号 600 字重展示字 |
| **Raycast** | 键盘优先与 keycap 提示样式；清晰的 focus 态；命令面板式快速切换思路；任务区紧凑内边距（16–24px） | 纯白 pill 主按钮、顶部红色斜纹、暗色单主题、Inter `ss03` 品牌字形 |
| **GitHub** | 用细线网格组织对比表与数据单元；等宽字体承载统计数字、ID 与标签；Diff/对比表的密度；双主题同构 | GitHub 绿作为通用主色、Mona Sans、页脚与营销网格纸背景 |
| **Stripe** | 表单的标签/说明/错误层级；数字使用等宽数字（`tnum`）；每屏一个主 CTA；说明型文案与空状态写法 | Stripe 靛紫色、渐变 mesh 背景、Söhne 300 字重、胶囊按钮、12–16px 大圆角卡片 |

## 3. Token 基座

### 3.1 文件职责

| 文件 | 职责 | 是否可改 |
| --- | --- | --- |
| `packages/web/src/ui-kit/tokens.css` | SearchLab 共享语义 token、间距、圆角、布局几何、动效 | **只读**（由 `_shared/ui-kit` 同步） |
| `packages/web/src/ui/tokens.css` | QJ 品牌覆盖：accent、状态色、相关性等级色、字体栈与局部几何 | 可改，但需同步本文档与对比度测试 |
| `packages/web/src/ui/theme.css` | Element Plus CSS 变量映射到语义 token | 仅在映射缺失时改 |
| `packages/web/src/main.ts` | 加载 Inter 400/500/600/700 与 IBM Plex Mono 500/600 | — |

新代码**禁止**硬编码颜色、字号、圆角或断点；统一走 CSS 变量与 `ui/breakpoints.ts`。

### 3.2 颜色语义

| 角色 | Light | Dark（默认） | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#F7F8FA` | `#0B0D11` | 应用画布 |
| `--surface` | `#FFFFFF` | `#12151B` | 卡片、表格、弹窗、输入框 |
| `--surface-raised` | `#F1F3F6` | `#191D26` | 表头、分组底板、次级容器 |
| `--surface-hover` | `#E8ECF2` | `#222733` | 行/项 hover |
| `--line` | `#E2E6EC` | `#242936` | 默认 1px 分隔线与边框 |
| `--line-strong` | `#CBD2DC` | `#343B4D` | 输入 hover、强调分隔、嵌套边界 |
| `--text` | `#0F172A` | `#F8FAFC` | 主文字 |
| `--text-muted` | `#475569` | `#94A3B8` | 次要说明、表头、元信息 |
| `--text-faint` | `#5D6B7E` | `#8896AB` | 占位、辅助标注；不承载关键信息 |
| `--accent` | `#2563EB` | `#60A5FA` | 图标/文字态强调、当前导航、链接 |
| `--accent-fill` | `#2563EB` | `#2563EB` | 主按钮填充（hover `#1D4ED8`，active `#1E40AF`） |
| `--accent-soft` | `rgba(37,99,235,.08)` | `rgba(96,165,250,.14)` | 选中底、提示底、轻量强调底 |
| `--success` | `#15803D` | `#34D399` | 通过、完成、已校准、正向指标 |
| `--warning` | `#EA580C` | `#FBBF24` | 待处理、草稿提醒、需关注 |
| `--danger` | `#DC2626` | `#FB7185` | 失败、失效、破坏性操作、低分告警 |
| `--info` | `#64748B` | `#94A3B8` | 中性状态、待仲裁/信息提示 |
| `--focus` | `#2563EB` | `#60A5FA` | 焦点环（`--focus-ring`） |

**accent 使用配比**：一屏中 accent 的视觉面积应保持在很低比例。它只出现在：主按钮、当前导航项、链接、选中控件、焦点环、主数据序列。禁止把 accent 当页面背景、大面积卡片底色或正文颜色。

### 3.3 相关性等级（业务色，不可挪用）

| 等级 | Light | Dark | 说明 |
| --- | --- | --- | --- |
| `grade-0` | `#475569` | `#94A3B8` | 不相关；中性冷灰，避免与 danger 混淆 |
| `grade-1` | `#DC2626` | `#FB923C` | 弱相关/偏题；需要注意但不等于系统失败 |
| `grade-2` | `#0369A1` | `#FACC15` | 部分相关/良好 |
| `grade-3` | `#15803D` | `#34D399` | 高度相关/完美 |

规则：等级必须同时显示数字（0–3）与/或文字标签，不能只靠颜色；在漏斗、分布条、GradeBadge、GradeScale 中保持同一映射；不要为了页面配色调整这四个值。

### 3.4 状态色规则

- `success / warning / danger / info` 各自搭配 `-soft` 背景与 `-on-tint` 文字，禁止用实色底 + 低对比文字。
- 状态徽标必须带文案或图标/符号，不能仅靠色点；`StatusBadge` 是唯一标准出口。
- `danger-fill` 只用于破坏性确认按钮（删除项目、作废轮次、覆盖黄金标签等），且必须配合 `AppPopconfirm` 或确认弹窗说明后果。
- 质检审批备注、算法 verdict 等**不同来源的结论必须视觉可分**（例如独立分区 + 标签），不得合并成一个状态胶囊。

### 3.5 无障碍对比底线

正文文字对比度 ≥ 4.5:1，大字与非文本控件 ≥ 3:1；两套主题都需通过 `packages/web/src/ui/themeContrast.test.ts`。禁止使用 `--text-faint` 作为错误提示或关键判分信息。焦点环使用 `--focus-ring`，不得移除 outline 而不提供替代。

## 4. 字体与排版

### 4.1 字体栈

- **Sans**：`Inter`（400/500/600/700）→ `system-ui` → `PingFang SC` / 系统中文。
- **Mono**：`IBM Plex Mono`（500/600）→ `ui-monospace` / `Menlo`。
- 中文正文交给系统中文回退，不要给中文强行加宽字距；英文标签与数字可使用轻微 tracking。

### 4.2 字号阶梯（工作台高密度）

| 角色 | 字号/字重 | 用途 |
| --- | --- | --- |
| 页面主标题 | 20–22px / 600 | `PageHeader` 标题，一页只出现一次主标题 |
| 区块标题 | 15–16px / 600 | 卡片/区块标题、弹窗标题 |
| 正文 | 13–14px / 400 | 默认正文、表单、表格内容 |
| 紧凑文字 | 12–13px | 表格辅助列、导航、筛选标签、按钮（按钮至少 13px） |
| 说明/元信息 | 12px | 表头、时间、口径说明、helper text |
| 微标签 | 11px / 500 | 大写英文 eyebrow、状态胶囊、keycap；中文尽量不小于 12px |
| 等宽数字/代码 | 11–13px / 500（Mono） | 查询串、hash、JSON、错误码、Diff、指标口径标签；表格数字启用 `font-variant-numeric: tabular-nums` |

规则：
- 标题靠字号与字重建立层级，不靠全大写或彩色；中文不要全大写化。
- 数值型内容统一 `tnum`；关键指标（nDCG、Kappa、ECE、百分比）右对齐或列内对齐。
- 每页至多一个 hero 级大标题（Landing hero 可用 `clamp(32px, 3.5vw, 50px)`，登录/空态引导 ≤ 38px）；工作台内不出现 40px+ 展示字（考试得分等大号指标数字除外）。

## 5. 布局、间距与几何

### 5.1 布局几何（来自共享 token）

- **Shell**：顶栏 `56px`（手机 `48px`）；侧边栏 `220px`，紧凑 `184px`；导航项高 `36px`；页面左右内边距 `24px`（≤959px 为 `16px`，≤639px 为 `12px`）。
- **内容宽度**：`narrow 860px`（阅读/表单/报告单列）、`default 1120px`、`wide 1280px`、`form 440px`（登录、设置等单列表单）。
- **间距**：4 / 8 / 12 / 16 / 24 / 32 / 48；卡片内边距 16–20px，弹窗内边距 24px（`--space-6`），页面区块间距 24–32px；表格单元格更紧凑（8–12px 垂直）。
- **圆角**：4px（小 chip、keycap）/ 6px（按钮、输入、卡片）/ 8px（容器、弹窗、指标卡）/ 9999px（状态胶囊、头像）。不使用 12px+ 的大圆角卡片，不使用胶囊主按钮。
- **阴影**：默认无阴影或 `--shadow-card`；浮层/弹层才用 `--shadow-popover`。深色下更依赖边框与 surface 阶梯。
- **动效**：`140ms cubic-bezier(0.2, 0, 0, 1)`；只动 `transform/opacity`，不使用 `transition: all`；`prefers-reduced-motion` 下关闭非必要动画。

### 5.2 响应式断点

统一使用 `ui/breakpoints.ts`：`phone ≤ 639px`、`compact ≤ 959px`、`laptop ≤ 1279px`。

- `compact` 以下：侧栏收为抽屉，页面头部操作可换行/收进更多菜单；筛选栏改为可折叠或纵向排列。
- `phone` 以下：表格不得产生页面级横向滚动，按既有响应式契约转为卡片/键值列表或受控横向滚动容器；任务台操作按钮保持全宽主操作 + 次操作。
- 触控目标不低于 `--tap-min`（36px），主操作不低于 `--tap-primary`（40px）；手机端避免相邻可点区域间距 < 8px。
- 修改布局后必须复跑响应式/样式契约测试（`packages/web/src/ui/*-contract.test.ts`、`packages/web/src/ui/patterns/*Responsive.test.ts` 与相关页面测试）。

## 6. 组件与页面模式

### 6.1 按钮与操作

- **主按钮**：`accent-fill` 底 + `--on-accent` 文字；每屏/每卡片区至多一个。工作台内高度 32–36px（Landing CTA 可 44–46px），圆角 6px。不用渐变、不用纯白/纯黑反色作为品牌主按钮。
- **次按钮**：`surface` + `line` 1px 边框 + `text`；hover 使用 `surface-hover`。
- **文字按钮/图标按钮**：用于表格行内低风险操作；图标按钮必须有 `aria-label` 与 tooltip。
- **危险按钮**：仅用于最终确认步骤；先在说明文字里写清影响范围（例如「将作废本轮 100 对标签」）。
- 按钮文案用动词 + 宾语：「开始标注」「提交仲裁」「创建门禁」「复制 Token」；加载中保持宽度避免抖动。

### 6.2 表单与设置

- 单列表单最大宽 `--content-form`（440px）；长 JSON/配置编辑可放宽到 `--content-default` 并保持标签在上。
- 标签在上、helper 在下；错误文案写「哪里错 + 怎么改」，用 `danger` 文字与边框，同时提供 `aria-describedby`。
- 相关字段成组（评分等级、指纹、质检比例、派发 JSON、现象标签模板），组间距 24px；保存条固定在底部或卡片尾部，只有一个主保存按钮。
- Secret/Token 只展示一次的场景必须明确提示，并使用 Mono 字体与复制按钮；不要用输入框伪造安全。
- 校验时机：失焦校验 + 提交时汇总定位到首个错误；不要每次按键即弹红。

### 6.3 表格、列表与筛选

- 表格是工作台主角：表头用 `surface-raised` + 12px muted 文字；行间 1px `line`；hover `surface-hover`；选中行用 `accent-soft` + 左侧 2px accent 指示。
- 首列放主标识（查询词/轮次名/门禁名），数字列右对齐并使用 `tnum`；长文本允许两行截断并保留 title/tooltip。
- ID、queryHash、Webhook 事件名、JSON 片段、门禁 Diff 使用 Mono 字体；hash 等长串可缩短显示但提供完整复制。
- 筛选栏 `FilterBar`：筛选条件一行内可扫读，激活条件用可移除 chip 或明确选中态；「清空」是文字按钮，不抢主操作；筛选变化后保留用户滚动/分页上下文，除非语义要求重置。
- 分页/游标加载：低分查询等长列表使用游标分页，加载更多保持列表稳定；空结果、加载中、错误三种状态必须分别实现。

### 6.4 指标卡与图表

- `MetricTile`：小号 muted 标签 + 大号 `tnum` 数值 + 口径/对比变化（如需）；变化方向用文字/箭头 + 语义色，不能只靠红绿。
- 图表（`CascadeFunnel`、`CoverageBar` 等）：弱化网格与坐标轴，主序列用 accent，等级分布沿用 `grade-*`；图例与直接标签优先，避免仅 hover 才能读到关键信息。
- 轮次报表、版本对比、低分现象分布必须可导出（JSON/CSV）且导出按钮与页面主操作区分层级；Diff 使用增删语义色（复用 success/danger 的 soft 变体），并保留文本标记（+/- / 增/删）。

### 6.5 标注与仲裁台（TaskShell）

三类内容自上而下清晰分区：**上下文（查询 / 商品 / 来源）→ 判定区（评分等级、现象标签、理由）→ 操作区**。

- 评分控件使用 `GradeScale` / `GradeBadge`；当前选择用 accent 边框/底 + 明确文字，不单靠颜色填充。
- 低于阈值的业务现象标签以胶囊形 chip 分组呈现，支持键盘选择；低分理由必填，校验失败聚焦到理由输入框。
- 键盘操作：常用动作有可见快捷键提示（keycap：`surface-raised` 底 + 1px `line` + Mono 字符，扁平化，不做 3D 键帽渐变）；`Esc` 关闭弹层，`Tab` 顺序与视觉顺序一致；提交后焦点移到下一条任务并播报状态（`aria-live`）。
- 手机端底部操作条固定且不遮挡内容；主操作（提交/通过）占主要宽度，跳过/标记为次操作。
- 仲裁页 A/B 匿名信息必须视觉对称，不得用颜色或位置暗示倾向；审批备注与算法结论分区展示。

### 6.6 弹窗、反馈与空状态

- 统一使用 `AppDialog` / `AppPopconfirm`，不自造遮罩层；同一时刻只开一个弹窗，不在弹窗上叠弹窗（除确认框）。宽度在手机上不超过视口减 24px，内容可滚动而操作区固定可见。
- 加载用 `AppSkeleton` 或局部 loading（不整页闪白）；成功/失败用轻量 message/toast + 必要时 `AppAlert` 持久说明；错误用 `ErrorState` 并提供重试/返回动作，禁止只显示原始堆栈。
- 空状态用 `EmptyState`：一句为什么为空 + 一个下一步动作（如「创建第一个轮次」）；区分「还没有数据」与「筛选无结果（带清空筛选）」。
- 破坏性确认标题直接说明对象与后果，确认按钮用具体动词（「删除项目」而非「确定」），默认焦点落在取消。

### 6.7 门禁与 Webhook 运维页

- 列表状态用 `StatusBadge`；门禁详情把「算法 verdict」与「审批结论/备注」分开展示，时间线与触发者信息完整。
- Webhook 投递日志用紧凑表格 + 展开详情（请求/响应/重试次数），事件名与 payload 用 Mono；失败重试操作明确区分「重试投递」与「编辑订阅」。
- 测试投递（`POST /:wid/test`）给出即时结果反馈，但不要用 toast 替代历史记录。

### 6.8 Landing / 登录 / Setup

- Landing（`/`）可适度表达品牌，但保持克制：最多一个 accent 主 CTA + 一个次 CTA；不使用大面积渐变 mesh、玻璃拟态、霓虹光晕或虚假仪表盘截图。
- 首页文案以真实能力与可验证指标为证（双盲双评、级联校准、门禁退出码 0/1/2、Token 节省等），不写空泛的「AI 赋能」。
- 登录/Setup 使用 `--content-form` 单列卡片，提供明确身份与演示入口；错误提示可定位且不泄露账号是否存在。

### 6.9 状态覆盖清单（交付前逐项检查）

任何新页面/组件必须覆盖：默认、hover、focus-visible、active、disabled、loading、空数据、筛选无结果、错误/重试、无权限（如需）、手机与窄屏布局、暗/亮两套主题。仅实现 happy path 不算完成。

## 7. 文案与语气

- 语言：中文为主，专有名词与指标保留通用写法（nDCG@10、Precision@10、MRR、Kappa/κ、ECE、JSON、Webhook）。
- 句式短、结论先行；说明口径时给出分子/分母或对比基线，不用「大幅提升」这类不可验证表述。
- 破坏性/不可逆操作写清对象、数量与后果；空状态给出下一步；错误提示避免指责用户，给可执行修复建议。
- 所有用户可见文案走 i18n（`packages/web/src/locales/`），不新增硬编码字符串；测试中需要断言时同步维护 locale 键。

## 8. Do / Don't

### Do
- 用 `surface` 阶梯 + 1px `line` 组织层级；深色模式优先用边框而非阴影。
- 全站复用 `ui/primitives` 与 `ui/patterns`；需要新变体时先扩展 pattern 及其测试。
- 一个视图/卡片区只放一个 accent 填充主按钮。
- 同时显示等级/状态的颜色与文本（或数字/图标），并用 `aria-*` 补全语义。
- 关键指标带口径与 `tnum`；ID/代码/日志用 IBM Plex Mono。
- 每个新界面同时检查 dark 与 light、桌面与手机、键盘路径与 reduced-motion。
- 修改输出前运行相关 Vitest（含 `themeContrast`、`styleContracts`、`responsiveContract`、`pageShellUsage`、`dialogUsage`、`check:ui-imports`）。

### Don't
- 不修改 `packages/web/src/ui-kit/`（由 `_shared/ui-kit` 同步生成）；品牌差异只写在 `packages/web/src/ui/` 覆盖层。
- 不硬编码十六进制颜色、像素断点或绕过 token / Element Plus 映射。
- 不使用渐变（包括渐变按钮/背景）、玻璃拟态、霓虹发光、彩色大底、超过 8px 的卡片圆角或胶囊主按钮（共享 `ui-kit` 的骨架屏 shimmer 动画除外，该目录只读）。
- 不把 `grade-*` 当装饰色，也不把 `success/warning/danger` 换色做品牌强调；不用 `--text-faint` 承载关键状态。
- 不堆叠卡片（card 套 card）、不滥用居中大标题、不在工作台使用 hero 级 40px+ 展示字。
- 不新增第二套图标风格或第二个 UI 组件库；不直接使用裸 Element Plus 弹窗/表单替代现有 primitives（除非 pattern 尚不存在并同步补测试）。
- 不只做颜色区分而不给文本/图标；不移除 `:focus-visible` 样式。
- 不把审批备注、算法 verdict、投递日志等不同来源信息混成一个状态或一个无分区卡片。

## 9. 交付验证清单

1. **Token/主题**：无硬编码颜色/断点；dark 与 light 对比度测试通过；新 token 同步本文件与 `ui/tokens.css`。
2. **组件合规**：页面使用 `PageHeader` / `TaskShell` / `DataTable` 等标准 pattern；弹窗走 `AppDialog`；导入检查 `pnpm --filter web check:ui-imports`。
3. **状态完整**：默认/悬停/焦点/禁用/加载/空/筛选无结果/错误/无权限全部验证。
4. **响应式**：639 / 959 / 1279 断点下无页面级横向溢出；任务台操作区可见；触控目标达标。
5. **可访问性**：键盘可完成主流程；focus-visible 可见；状态不只靠颜色；图标按钮有 aria-label；reduced-motion 生效。
6. **测试**：`pnpm --filter web test` 通过（至少覆盖相关页面测试与 `ui/` 契约测试）。
