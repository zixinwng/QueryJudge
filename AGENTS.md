# QueryJudge — AGENTS.md

## 项目概览与技术栈
- **定位**：搜索相关性评估平台，支持人工标注、质检、LLM 预标注与级联校准（pnpm Monorepo）。
  - **边界说明**：统一承接 SearchLab 体系内的离线相关性评测、回归门禁（`gate_runs`）与验收职责；Badcase 治理归属 `CaseLoop`，规则生成与沙箱回放归属 `RulePilot`，线上流量实验归属 `TrafficLab`。
- **技术栈**：TypeScript、Hono、Drizzle ORM（SQLite/D1 与 PostgreSQL 双方言）、Vue 3 + Pinia + Vue I18n、Vitest、Node.js `>=22.12`。
- **目录结构**：
  - `packages/core`：共享领域模型、SQLite（`drizzle/`，当前迁移至 `0018`）与 PG（`drizzle-pg/`）Schema、Hono 路由（`packages/core/src/routes/`）
  - `packages/core/src/gates/`：离线回归门禁领域（请求校验、指标/阈值判定、fast/hybrid 生命周期与完成回调）
  - `packages/core/src/routes/gates.ts`：门禁 HTTP 接口（`POST/GET /projects/:id/gates`、`GET /gates/:gate_run_id`）；`routes/webhooks.ts` 同时提供事件订阅与 `POST /:wid/test` 测试投递
  - `packages/core/src/judging/`：评分、指纹（`queryHash` NFKC）、症状标签、复用/终局、低分查询（含游标分页）与轮次状态
  - `packages/worker`：Cloudflare Workers + D1 + Queue 宿主
  - `packages/server`：Node.js + SQLite / PostgreSQL 宿主
  - `packages/web`：Vue 3 评估工作台；标注/仲裁台支持低于阈值的业务现象标签胶囊，轮次报表含低分现象分布与 JSON/CSV 导出、版本对比含 Diff 导出
  - `packages/web/src/ui-kit/`：由 `../_shared/ui-kit/` 单向同步的共享 UI 基座（tokens/shell/AppShell/DemoStatusChip/展示原语），同步校验命令（SearchLab 工作区布局下）：`node ../_shared/sync-ui-kit.mjs --check --target "$(pwd)"`
  - `packages/web/src/pages/ProjectSettingsPage.vue`（`/settings/projects/:id`）：项目评分等级、指纹、质检比例、派发 JSON 与现象标签模板配置；`WebhooksPage.vue`（`/projects/:id/webhooks`）与 `GatesPage.vue` / `GateDetailPage.vue`（`/projects/:id/gates[/:gateId]`）分别承接 Webhook 运维与门禁审阅（审批备注独立于算法 verdict）
  - `packages/api-client` / `packages/cli` / `packages/mcp` / `packages/e2e-mcp`：客户端、CLI（`qj gate run|status`、退出码 0/1/2）、MCP 服务（`create_regression_gate` / `get_regression_gate`）与端到端测试
  - `scripts/e2e-mcp.mjs`：真实 wrangler + stdio MCP + CLI 的端到端冒烟脚本
  - `openspec/specs/`：基线规格文档（Living Specs）
- **常用构建与测试命令**：
  - 各包测试：`pnpm -r test`（注：根 `package.json` 无 `test` 脚本，需用 `-r` 或 `--filter`）
  - 构建 PG 版本与迁移校验：`pnpm build:pg`
  - 客户端边界检查：`pnpm check:client-boundary`
  - MCP 端到端测试：`pnpm e2e:mcp`
  - OpenSpec 严格校验：`openspec validate queryjudge-matrix-readiness --strict`

---

## 1. 事实来源与上下文边界（Source of Truth）
- 本项目的**唯一事实来源**是 `openspec/specs/` 与当前实际源码及测试用例。
- `openspec/changes/archive/` 及历史归档目录仅供追溯，**严禁作为新功能开发的依据**。

## 2. 知识库检索规范（Codebase Memory MCP First）
- 探索不熟悉的模块、追踪调用链（callers/callees）、分析跨模块影响面时，**必须优先调用 `codebase-memory-mcp`**（`get_architecture`、`search_graph`、`trace_path`、`get_code_snippet`）进行图谱结构化查询，禁止一上来就全仓库盲目 `grep` 或整文件通读以节省上下文配额。
- 得出结论后，再用精确源码片段做最终核验再动手修改。

## 3. 迭代工作流（OpenSpec Workflow）
- 所有新需求与架构变更统一走 OpenSpec 增量流程：
  1. 方案探索（`/opsx:explore` / `openspec-explore`）
  2. 生成提案与增量规格（`/opsx:propose` / `openspec-propose`）
  3. 按任务清单实施（`/opsx:apply` / `openspec-apply-change`）
  4. 验收后合并规格并归档（`/opsx:archive` / `openspec-archive-change`）
- **实施阶段 TDD 纪律（Red-Green-Refactor）**：执行 `apply` 阶段修改代码时，必须先编写失败测试（Red）并确认失败原因，再编写最小实现使测试通过（Green），最后做必要局部重构（Refactor）并复跑测试；遇到复杂 Bug 或高风险模块时，可按需触发独立 TDD / 调试技能。
- **证据优先（Evidence over claims）**：任何改动完成前，必须附上真实跑通的测试、类型检查或构建日志输出作为完成证据。

## 4. Andrej Karpathy LLM 编码行为准则（Karpathy Guidelines）
- **先想后写（Think Before Coding）**：不要默默猜测需求或隐藏假设；遇到需求歧义、多解方案或潜在冲突时，先停下来说明假设与权衡并向用户确认。
- **简洁优先（Simplicity First）**：只写满足当前需求所需的最小代码；绝不过度设计、不提前搞不必要的抽象，不添加未被要求的功能或配置开关。
- **外科手术式修改（Surgical Changes）**：只修改与当前任务直接相关的代码行；不要顺手重构无关代码、不乱改已有风格或注释；仅清理自己本次修改产生的无用导入或死代码。
- **目标驱动验证（Goal-Driven Execution）**：动手改代码前，先把需求转化为可验证的完成标准（如先写复现问题的测试或检查脚本），持续迭代直到全部验证通过。

## 5. 执行纪律与文档自维护
- **隔离分支与现场保护**：在独立特性分支或 Git Worktree 中执行变更；严禁直接修改主分支或跨出本仓库目录修改外部文件；任务失败或验证未通过时，严禁执行 `git reset --hard` 销毁现场。
- **自维护项目地图**：若本次修改新增或变更了核心目录、技术栈、常用构建/测试命令或职责边界，**必须顺手更新本文件顶部「项目概览与技术栈」**，保持文档与代码一致。
- **共享 UI 只读（ui-kit）**：`packages/web/src/ui-kit/` 由 `../_shared/ui-kit/` 同步生成（文件头含 `GENERATED FROM _shared/ui-kit`），**严禁在本子项目内直接编辑**；公共外壳、Token 与展示原语只能在 `_shared/ui-kit/` 修改后运行同步脚本，并以 `--check` 零漂移作为验收门禁。业务侧只保留品牌主题覆盖与页面插槽/逻辑。
- **精简结构化回执**：任务结束时，请按以下精简格式汇报：
  - **改动摘要**：列出关键变更点与涉及模块（1-5 条）。
  - **验证结果**：列出实际运行的测试/构建/边界检查命令及通过情况。
  - **文档同步**：说明是否更新了本仓库 `AGENTS.md` 或相关 `openspec/specs/`。
