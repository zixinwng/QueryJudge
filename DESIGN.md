---
version: alpha
name: QueryJudge (QJ) Design System
description: "QueryJudge 的生产级界面设计契约。以 Linear、Raycast、GitHub、Stripe 的成熟产品经验为基准，结合搜索相关性评估工作台的业务特征，定义可执行的目标视觉规范；实现必须先向本文收敛，再同步 token 与契约测试。"
license: "Internal project documentation. Target token values live in packages/web/src/ui-kit/tokens.css (shared base) and packages/web/src/ui/tokens.css (QJ overrides)."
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
  landingDisplay:
    fontFamily: Inter
    fontSize: 56px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.035em
  pageTitle:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.02em
  sectionTitle:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0.04em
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
  microLabel:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0.04em
  mono:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
rounded:
  xs: 4px
  sm: 6px
  md: 6px
  lg: 8px
  panel: 8px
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
    height: 34px
    padding: 0 14px
  button-secondary:
    backgroundColor: "transparent"
    textColor: "var(--text)"
    border: "1px solid var(--line-strong)"
    rounded: "{rounded.sm}"
    height: 34px
    padding: 0 14px
  button-danger:
    backgroundColor: "var(--danger-fill)"
    textColor: "var(--on-danger)"
    rounded: "{rounded.sm}"
    height: 34px
    padding: 0 14px
  text-input:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    border: "1px solid var(--line)"
    rounded: "{rounded.sm}"
    padding: 8px 12px
  data-table:
    backgroundColor: "var(--surface)"
    headerBackground: "var(--surface-raised)"
    textColor: "var(--text)"
    rounded: "{rounded.md}"
    headerLabel: "{typography.microLabel}"
    fontSize: 13px
  metric-tile:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    rounded: "{rounded.md}"
    padding: 16px
    valueFont: "IBM Plex Mono"
    valueSize: 24px
  status-badge:
    backgroundColor: "var(--info-soft)"
    textColor: "var(--info-on-tint)"
    rounded: "{rounded.full}"
    padding: 2px 8px
  grade-badge:
    backgroundColor: "var(--accent-soft)"
    textColor: "var(--accent-on-tint)"
    rounded: "{rounded.xs}"
    padding: 2px 8px
  dialog:
    backgroundColor: "var(--surface)"
    textColor: "var(--text)"
    border: "1px solid var(--line)"
    rounded: "{rounded.lg}"
    padding: 24px
  keycap:
    backgroundColor: "var(--surface-raised)"
    textColor: "var(--text-muted)"
    rounded: "{rounded.xs}"
    padding: 1px 6px
---

# QueryJudge Design System

> **本文档的性质**：这是 QJ 向生产级产品看齐的**目标设计规范**，不是对现有页面的描述。文中数值与规则来自 Linear、Raycast、GitHub、Stripe 的公开设计分析，并结合 QJ 的评测业务重新制定；当实现与本文冲突时，**改实现并补齐契约测试**，不要反过来篡改本文迁就现状。

## 1. 设计立场

QueryJudge 是搜索/推荐团队评估相关性的**测量仪器**，不是内容消费产品。用户来领题、判分、仲裁、对账、查证据、下结论。界面应当同时具备：

- **Linear 的冷静与精确**：默认深色、分层克制的 surface 阶梯、1px 发丝边线、极低比例的强调色、紧凑的 6px 几何。
- **Raycast 的键盘效率**：56px 紧凑顶栏、面板式容器、清晰的焦点环、键帽风格的快捷键提示、弹窗像命令面板一样利落。
- **GitHub 的数据秩序**：用发丝网格组织对比表与数据单元，微标签与数值使用等宽字体，明暗双主题共享同一骨架。
- **Stripe 的排版纪律**：清晰的标题/正文/说明/错误层级，每屏一个主 CTA，所有数字使用 tabular figures，表单说明先于报错。

### 必须体现在界面上的 6 个视觉动作

1. **平面优先，边框优先**：工作台卡片、列表、表格不使用投影；层级由 `bg → surface → surface-raised → surface-hover` 四级阶梯与 1px `line` 表达。只有浮层、下拉、弹窗使用 `--shadow-popover`。
2. **紧凑几何**：卡片、按钮、输入框统一 6px 圆角；弹窗/大容器 8px；状态胶囊与头像全圆。禁止 12px+ 卡片与胶囊主按钮。
3. **单一强调色**：品牌蓝只出现在主按钮、当前导航、链接、选中态、焦点环和主图表序列；一屏视觉占比保持克制。状态色 `success/warning/danger/info` 与业务等级色 `grade-0..3` 不得混用或装饰化。
4. **等宽数据层**：页面标题 22px/600、区块标题 13px 大写小标、表头 11px/600 加字距、正文 13–14px；ID、hash、JSON、Diff、Webhook 事件、指标口径与数值使用 `IBM Plex Mono` + `tabular-nums`。
5. **表格式思考**：表格是主角，表头 `surface-raised` + 11px 微标签，行间 1px 发丝线，选中行 `accent-soft` + 左侧 2px accent 指示；对比表/差异表使用共享边框的数据单元（GitHub grid-frame）。
6. **克制的 Landing**：使用 1120px 内容列、56px 导航、`clamp(36px, 4vw, 56px)` 紧凑主标题、72px 区块间距、40px CTA；面板带 1px 边框与 6px 圆角，不使用渐变、毛玻璃、霓虹或虚假营销装饰。

## 2. 四个生产级参考的取舍

| 参考 | 吸收到 QJ 的规则 | 明确不照搬 |
| --- | --- | --- |
| **Linear** | 深色 surface 阶梯、1px hairline、强调色稀缺、紧凑 6–8px 圆角、负字距紧凑标题、无投影卡片；工作台壳层与列表秩序 | `#010102` 近纯黑画布、薰衣草品牌色、营销截图墙、80px 巨型展示字 |
| **Raycast** | 56px 顶栏、36px 导航项、命令面板式密度、键帽快捷键提示、surface 阶梯替代阴影、清晰 focus 态；任务台与弹窗 | 白色胶囊主按钮、红色斜纹 hero、暗色单主题、Inter `ss03` 字形彩蛋 |
| **GitHub** | 发丝网格数据单元、表头/指标等宽微标签、对比表/事件表密度、明暗同构、紧凑 13–14px 正文 | GitHub 绿作为主操作色、Mona Sans、页脚与网格纸营销背景 |
| **Stripe** | 标题/正文/说明/错误四层文案结构、单主 CTA、tabular figures、表单校验节奏、留白与分隔纪律 | 靛紫品牌色、渐变 mesh、Söhne 300 字重、胶囊按钮、12–16px 大圆角 |

> 说明：QJ 原有的品牌蓝（`#2563EB` / dark `#60A5FA`）和相关性等级色 `grade-0..3` 是业务资产，保留；四个参考只提供**结构、层级、密度、动效与排版方法**，不替换品牌语义。

## 3. Token 基座与实现边界

### 3.1 文件职责

| 文件 | 职责 | 规则 |
| --- | --- | --- |
| `packages/web/src/ui-kit/tokens.css` | SearchLab 共享基础 token（几何、语义色、字体栈） | **只读**，由 `_shared/ui-kit` 同步 |
| `packages/web/src/ui/tokens.css` | QJ 覆盖层：accent、状态色、等级色、字体栈、共享几何收敛（如 `--radius-md: 6px`） | 可改，但必须同步本文与 `themeContrast` / `designSystemContract` 测试 |
| `packages/web/src/ui/theme.css` | Element Plus CSS 变量映射与 QJ 全局收敛规则（PageHeader、表格表头、导航字号） | 只放全局映射/收敛，不写页面特例 |
| `packages/web/src/ui/props` / `patterns` | QJ 组件与页面模式（`AppButton`、`AppDialog`、`DataTable`、`MetricTile` 等） | 新页面必须复用，禁止绕开 primitives |
| `packages/web/src/ui/designSystemContract.test.ts` | 本文档的自动化护栏 | 任何新规则同时补测试 |

### 3.2 色彩语义

| 角色 | Light | Dark（默认） | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#F7F8FA` | `#0B0D11` | 应用画布 |
| `--surface` | `#FFFFFF` | `#12151B` | 卡片、表格、弹窗、侧栏、顶栏 |
| `--surface-raised` | `#F1F3F6` | `#191D26` | 表头、分组底板、次级容器 |
| `--surface-hover` | `#E8ECF2` | `#222733` | 行/项 hover |
| `--line` | `#E2E6EC` | `#242936` | 默认 1px 分隔线与边框 |
| `--line-strong` | `#CBD2DC` | `#343B4D` | 输入 hover、强调分隔、嵌套边界 |
| `--text` | `#0F172A` | `#F8FAFC` | 主文字 |
| `--text-muted` | `#475569` | `#94A3B8` | 次要说明、表头、元信息 |
| `--text-faint` | `#5D6B7E` | `#8896AB` | 辅助标注；不承载错误或关键判分信息 |
| `--accent` | `#2563EB` | `#60A5FA` | 图标/文字态强调、当前导航、链接 |
| `--accent-fill` | `#2563EB` | `#2563EB` | 主按钮填充（hover `#1D4ED8`，active `#1E40AF`） |
| `--accent-soft` | `rgba(37,99,235,.08)` | `rgba(96,165,250,.14)` | 选中底、提示底、当前导航底 |
| `--success` | `#15803D` | `#34D399` | 通过、完成、已校准 |
| `--warning` | `#EA580C` | `#FBBF24` | 待处理、草稿提醒、需关注 |
| `--danger` | `#DC2626` | `#FB7185` | 失败、失效、破坏性操作 |
| `--info` | `#64748B` | `#94A3B8` | 中性状态、信息提示 |
| `--focus` | `#2563EB` | `#60A5FA` | 焦点环（`--focus-ring`） |

**使用纪律**：深色模式是首屏默认，但 light 必须完整可用且层级等价。正文对比度 ≥ 4.5:1，大字与非文本控件 ≥ 3:1；状态与等级不得只靠颜色区分。

### 3.3 相关性等级（业务色，不可挪用）

| 等级 | Light | Dark | 含义 |
| --- | --- | --- | --- |
| `grade-0` | `#475569` | `#94A3B8` | 不相关（中性冷灰） |
| `grade-1` | `#DC2626` | `#FB923C` | 弱相关/偏题 |
| `grade-2` | `#0369A1` | `#FACC15` | 部分相关/良好 |
| `grade-3` | `#15803D` | `#34D399` | 高度相关/完美 |

规则：等级必须带数字或文字标签；GradeBadge、GradeScale、漏斗、分布条使用同一映射；严禁为配色调整这四个值。

## 4. 字体与排版

- **Sans**：Inter（400/500/600/700，按需加载；禁止使用未加载的 450/650 等中间字重）。
- **Mono**：IBM Plex Mono（500/600），用于数值、代码、ID、hash、事件名、表头微标签与 keycap。

| 角色 | 字号/字重/字距 | 用途 |
| --- | --- | --- |
| Landing Display | `clamp(36px, 4vw, 56px)` / 600 / `-0.035em` / 1.1 | 首页 H1 主行，一页仅一处 |
| Page Title | 22px / 600 / `-0.02em` | 工作台页面标题 |
| Section Title | 13px / 600 / `0.04em` / uppercase | 区块小标题、SectionHeader |
| Body | 14px / 400 / 1.5 | 默认正文 |
| Compact | 13px / 400 / 1.45 | 表格、导航、按钮、筛选 |
| Meta | 12px / 400 | 说明、时间、helper text |
| Micro Label | 11px / 600 / `0.04em` | 表头、指标标签、eyebrow、状态胶囊 |
| Mono Value | 22–24px / 600 / `-0.03em` | 指标卡大数字、得分 |
| Mono Data | 11–12px / 500 | 查询串、hash、JSON、Diff、日志、Webhook 事件 |

排版原则：
- 标题靠字号、字重和负字距建立层级，不靠彩色；工作台内不出现 40px+ 展示字（大号指标/得分数字除外）。
- 所有数字单元格启用 `font-variant-numeric: tabular-nums`；关键指标列右对齐或统一基线。
- 中文正文不使用全大写化与过宽字距；英文微标签可用 uppercase 与 `0.04em`。

## 5. 几何、间距与动效

- **布局宽度**：`narrow 860px`、`default 1120px`、`wide 1280px`、`form 440px`；Landing 主内容列固定 1120px。
- **Shell**：顶栏 56px（手机 48px）；侧栏 220px / 紧凑 184px；导航项 36px；页面左右内边距 24px（≤959px 16px，≤639px 12px）。
- **间距阶梯**：4 / 8 / 12 / 16 / 24 / 32 / 48；卡片内边距 16px（紧凑 12px）、弹窗 24px（`--space-6`）、页面区块 24–32px；Landing 区块上下 72px（手机 64px）。
- **圆角**：4px（小标签、keycap、徽标）/ 6px（按钮、输入、卡片、表格、指标卡）/ 8px（弹窗、面板）/ 9999px（状态胶囊、头像）。卡片不得使用 12px+ 大圆角。
- **阴影**：工作台卡片/列表/表格/任务区**无投影**；浮层、下拉、popover、弹窗按需使用 `--shadow-popover`；禁止装饰性投影和 inset accent 阴影（选中指示用边框或 2px 色条）。
- **动效**：`140ms cubic-bezier(0.2, 0, 0, 1)`；仅动 `transform/opacity` 或颜色/边框；禁止 `transition: all`；`prefers-reduced-motion` 下关闭非必要动画。
- **断点**：只允许 `639 / 959 / 1279`（`ui/breakpoints.ts`）；`phone ≤639`、`compact ≤959`、`laptop ≤1279`。

## 6. 组件规范

### 6.1 按钮

> Dashboard 2.0：焦点轮次卡作为 Command Center（2px accent 顶边 + 28px Mono 进度数字 + 进度条 + 下一步主 CTA + 次级操作），该轮次的质量健康指标始终嵌入在焦点卡片内部（`#focus-health`）作为无外框的 4 列指标条，不拆到页面顶部；最近轮次保持紧凑列表。标注员视图不显示管理健康指标，直接展示待办入口与最近轮次。

- **主按钮**：`accent-fill` 底 + 白色文字；高度 34px（紧凑 28px），圆角 6px，`font-weight: 500`；每屏/每卡片区至多一个。Landing CTA 40px。
- **次按钮**：透明/表面底 + 1px `line-strong` + `text` 文字，hover `surface-hover`。
- **文字/幽灵按钮**：用于表格行内与低强调动作；图标按钮必须有 `aria-label` 与 tooltip。
- **危险按钮**：使用 `danger-fill`，只出现在最终确认步骤；确认文案写清对象与后果与数量。
- 禁止渐变按钮、胶囊主按钮、纯白反色主按钮、彩色大面积按钮。

### 6.2 表单与设置

- 单列表单最大宽 `--content-form`（440px）；标签在上、helper 在下；错误文案包含“哪里错 + 怎么改”，使用 `danger` 文字与边框并关联 `aria-describedby`。
- 相关字段成组（评分等级、指纹、质检比例、派发 JSON、现象标签模板），组间距 24px；每组只有一个主保存按钮。
- 输入/选择/日期控件圆角 6px、高度 ≥32px；焦点呈现 2px `--focus` 轮廓或 `--focus-ring`，不得仅改边框颜色或移除 outline。
- Secret/Token 仅展示一次的场景使用 Mono 字体与复制按钮，并明确不可再次查看。

### 6.3 数据表格（DataTable）

- 外框 1px `line` + 6px 圆角 + `surface` 底；表头 `surface-raised`、11px / 600 / `0.04em`、`text-muted`；表头高 36px。
- 正文 13px；单元格垂直内边距 9px；行间 1px `line`；hover `surface-hover`；首列 500 字重。
- 数值、hash、事件名、JSON 使用 Mono + tabular figures；数字列右对齐。
- 选中/焦点行使用 `accent-soft` 底或左侧 2px accent 条（边框/伪元素实现，不用阴影）。
- 手机端（≤639px）收起为卡片列表，不得出现页面级横向溢出；空数据、加载中、筛选无结果、错误分别处理。

### 6.4 指标卡与图表

- `MetricTile`：`surface` 底 + 16px 内边距；标签 11px/600 muted，数值 24px Mono 600（tabular），提示 11px faint；非交互卡片无 hover 反馈。
- 指标有两种合法布局，禁止混用：
  - **独立指标卡**（`qj-metric-grid`，用于绩效/报表页）：保留 `surface` 底 + 1px `line` + 6px 圆角，卡片之间 16px 间距；不再嵌套进已有边框/圆角面板内部。
  - **嵌入式指标条**（Dashboard 焦点卡内的 `#focus-health` / `health-grid`）：无外框、无圆角网格，单元透明无边框，只用 1px 竖向 `line` 分隔，首列去左线与左内边距；≤959px 转 2 列、≤639px 转单列并用横向分隔线。健康指标属于焦点轮次本身，必须留在焦点卡片内，不得移到页面顶部。
- 图表弱化网格与坐标轴；主序列使用 accent，等级分布沿用 `grade-0..3`；图例与直接标签优先，关键数字不得只能 hover 获取。
- 占比/漏斗/覆盖条使用 1px 发丝基线，不添加装饰性渐变。

### 6.5 标注与仲裁台（TaskShell）

- 三区自上而下：**上下文（查询/商品/来源）→ 判定区（等级、现象标签、理由）→ 操作区**；区块间距 24px，标题区 1px 分隔。
- 标注/仲裁 Focus 模式改为**手动进入**：在 `/tasks` 与 `/arbitration` 页顶栏显示「进入专注」按钮，点击后才隐藏侧栏并将内容区放宽到 1280px；同一按钮切换为「退出专注」，退出后保持当前页面不跳转。切换到其他路由自动退出专注，不继承隐藏侧栏状态。
- **左右面板统一头部**：待评/待仲裁样本面板与判定面板都使用全局 `qj-panel-head`（`surface-raised` 底、1px 底边、10px 16px 内边距）：左侧 11px Mono/600 标题（待评样本 / 待仲裁样本 / 判定面板 / 终裁面板），右侧 10px Mono 元信息（只读 / 快捷键提示）。不允许出现一侧有标题条、另一侧直接裸露内容的情况。
- `GradeScale` / `GradeBadge` 选中态用 accent 轮廓/底色 + 明确文字/数字；低分理由必填，失败时聚焦到理由输入框。
- 判定面板头部右侧是唯一快捷键提示（`0-{max} 选档 · Tab/Enter 写理由 · Ctrl/⌘+Enter 提交`）；面板主体独立内边距，不再在下方重复放置同类提示造成文案冲突。
- 标注/考试/仲裁共用同一套键盘逻辑（`useJudgementKeyboard`）：数字键选档后**保持焦点不跳走**，可连续按其他数字改分；只有按 `Tab` 或 `Enter` 才将焦点移入理由输入框（`grading-reason` / `arbitration-reason`）；统一使用 `Ctrl/⌘ + Enter` 提交（理由框内普通 Enter 仅换行，不提交）。
- 快捷键提示采用 keycap（`surface-raised` 底 + 1px `line` + Mono 字符，4px 圆角，扁平无 3D 渐变）；`Esc` 关闭弹层，`Tab` 顺序与视觉顺序一致；提交后焦点移到下一条并 `aria-live` 播报。
- 手机端底部操作条固定且不遮挡内容；主操作占主要宽度。仲裁 A/B 信息视觉对称，审批备注与算法 verdict 分区展示。

### 6.6 弹窗、反馈与空状态

- 统一 `AppDialog` / `AppPopconfirm`；背景 `--surface`、1px `line`、8px 圆角、24px 内边距；同屏只开一个弹窗。
- 手机端宽度不超过视口减 24px，body 可滚动、操作区可见；默认焦点落在取消或首个输入。
- 加载使用 `AppSkeleton` 或局部 loading；错误使用 `ErrorState` 并给重试/返回；空状态使用 `EmptyState`：“为什么空 + 一个下一步动作”，区分无数据与筛选无结果。

### 6.7 门禁、Webhook 与报表运维

- 状态使用 `StatusBadge`（颜色 + 文案/符号）；算法 verdict 与审批结论/备注独立分区，时间线与触发者完整。
- Webhook 投递日志使用紧凑 DataTable + 展开详情，事件名/payload 用 Mono；失败重试与编辑订阅层级分开。
- 版本对比/Diff 使用增删语义色（复用 success/danger 的 soft 变体）并保留 `+/-` 文本标记；报表与低分查询分布支持 JSON/CSV 导出，导出按钮不与主操作抢层级。

### 6.8 Landing、登录与 Setup

- Landing 使用 1120px 内容列、56px 导航、居中 72px 区块间距；主标题 56px/600 紧字距，副标题 15px；主 CTA 40px/6px 圆角，次 CTA 为文字链接。
- 首屏 Hero 采用 GitHub 式 framed panel：最大宽 1120px、1px 边框、6px 圆角；顶部一条 `bg` 底 Mono 元信息栏（产品标识 / 运行状态），下方 2 栏栅格（左侧文案、右侧真实评测面板）；手机端去掉左右边框并收紧内边距。Hero 下方 facts 指标条保持 28px 上间距（手机 16px），其余区块不再绘制左右竖框，避免重复套框。
- 页内锚点定位统一以「内容顶部对齐 88px（sticky 导航下方）」为准，左右分栏顶部保持一致。
- 首屏 Hero 右侧展示真实的评测面板：`surface` 底、1px 边框、6px 圆角、Mono 元信息、等宽指标与等级数字；不使用虚假截图或装饰性插画。
- 卡片/面板统一 6px 圆角与发丝边线（模式卡、运行台、结果表、对比表、代码块、链路条）；表格与数据带使用 GitHub 式共享边线。
- 不使用渐变（背景/按钮/装饰）、毛玻璃、霓虹光晕、彩色大底或 12px+ 大圆角；不使用模糊 sticky 导航。
- 登录/Setup：440px 单列卡片，`surface` 底 + 1px `line` + 8px 圆角 + 32px 内边距；品牌区保持克制，错误可定位且不泄露账号存在性。

### 6.9 Shell 2.0 与命令面板

- 顶栏保持 56px，内容从左到右：品牌 → 项目切换（ghost select，hover 才显示边框；不再重复显示当前页标题/面包屑）→ 命令面板触发按钮 → 主 CTA「新建评测」→ 主题切换/租户 Token → 演示模式胶囊。
- 侧栏分组标题使用 10px Mono 大写字距；导航项 32px 高；当前项 `accent-soft` 底 + 左侧 2px accent 色条（伪元素或 border，不用 inset 阴影）；侧栏底部使用 sticky 简版账号行（头像 + 邮箱 + `···` 图标），**整行按钮可点击**并有 hover/focus 反馈，导航滚动时始终贴底可见。点击整行向上弹出二级菜单：项目设置、API Token、帮助与反馈、退出登录（均绑定真实命令，不放置不可点击的装饰项）；姓名与完整邮箱通过按钮 title/aria-label 提供；移动端保持抽屉底部账号区。
- 命令面板：`⌘K` / `Ctrl+K` 或点击顶栏入口打开；620px 宽、8px 圆角、1px `line-strong`、`shadow-popover`；46px 搜索输入行 + 分组结果 + 底部键帽提示栏。命令源包含：侧栏导航（分组「导航」）、其他项目（「项目」）、新建评测/切换主题/API Token（「操作」）；支持过滤、↑↓ 循环选择、Enter 执行、Esc/点击遮罩关闭、焦点还原、`role=dialog/listbox/option` 无障碍语义。
- 手机端（≤639px）隐藏命令入口与顶部账号区，账号与退出保留在抽屉底部。

### 6.10 状态覆盖清单

任何新页面/组件必须覆盖：默认、hover、focus-visible、active、disabled、loading、空数据、筛选无结果、错误/重试、无权限（如需）、手机与窄屏布局、暗/亮两套主题、键盘路径与 reduced-motion。只做 happy path 不算完成。

## 7. 文案与语气

- 中文为主，指标/专有名词保留通用写法（nDCG@10、Precision@10、MRR、Kappa/κ、ECE、JSON、Webhook）。
- 短句、结论先行；口径说明给出分母/基线，不写不可验证的夸张表述。
- 破坏性操作写清对象、数量与后果；错误提示给可执行修复；所有用户可见文案走 `packages/web/src/locales/` 的 i18n 键。

## 8. Do / Don't

### Do
- 用 `surface` 四级阶梯 + 1px `line` 建立层级；卡片、列表、表格、任务区不加阴影。
- 用 6px 卡片/控件圆角、8px 弹窗圆角、4px 小徽标；保持紧凑 4/8/12/16/24/32/48 间距。
- 每个视图/卡片区只放一个 accent 填充主按钮；其余动作用次按钮/文字按钮。
- 表格、指标与大号数字使用 Mono + `tabular-nums`；微标签 11px/600/`0.04em`。
- 状态/等级同时传达文案或符号；焦点环始终可见。
- 新页面复用 `PageHeader`/`SectionHeader`/`TaskShell`/`DataTable`/`MetricTile`/`AppDialog`/`AppButton`。
- 改动后运行 `pnpm --filter web test`、`pnpm --filter web check:ui-imports` 与 `pnpm --filter web build`。

### Don't
- 不修改 `packages/web/src/ui-kit/`（由 `_shared/ui-kit` 同步生成）；QJ 差异写在 `ui/` 覆盖层。
- 不硬编码十六进制颜色、像素断点、像素圆角或绕过 token / Element Plus 映射。
- 不使用渐变（共享 `ui-kit` 骨架屏 shimmer 动画除外，文件只读）、毛玻璃/`backdrop-filter`、霓虹、装饰投影或 inset accent 阴影。
- 不使用超过 8px 的卡片/弹窗圆角、胶囊主按钮、未加载的 Inter 字重（仅 400/500/600/700）。
- 不用 `grade-*` 当装饰色，不换色复用状态色；不用 `--text-faint` 承载关键状态与错误。
- 不只做颜色区分而不给文本/图标；不移除 `:focus-visible` 或使用 `outline: none`；不使用 `transition: all`。
- 不在工作台使用 40px+ 展示字、卡片套卡片、居中大标题或彩色大底；不把审批备注、算法 verdict、投递日志混成一个无分区状态。
- 不为了迁就旧实现而修改本文档的视觉规则；发现偏差先改代码并补测试。

## 9. 交付验证清单

1. **Token/主题**：无新增硬编码颜色/断点/像素圆角；dark 与 light 对比度测试通过；新 token 同步本文与 `ui/tokens.css`。
2. **组件合规**：页面使用 `PageHeader`/`DataTable`/`TaskShell` 等标准 pattern；弹窗走 `AppDialog`；`pnpm --filter web check:ui-imports` 通过。
3. **样式契约**：`designSystemContract.test.ts` 通过（无渐变/玻璃/硬编码色/非法字重/禁用 outline/inset accent 阴影/卡片投影）。
4. **状态覆盖**：默认/悬停/焦点/禁用/加载/空/筛选无结果/错误/无权限全部验证。
5. **响应式**：639 / 959 / 1279 断点下无页面级横向溢出；触控目标 ≥36px、主操作 ≥40px；任务台操作区可见。
6. **可访问性**：键盘可完成主流程；focus-visible 可见；状态不只靠颜色；图标按钮有 aria-label；reduced-motion 生效。
7. **回归**：`pnpm --filter web test`（含 `themeContrast`、`styleContracts`、`responsiveContract`、`designSystemContract` 与页面测试）与 `pnpm --filter web build` 全绿。
