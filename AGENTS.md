# QueryJudge — AGENTS.md

## 项目概览与技术栈
- **定位**：搜索相关性评估平台，支持人工标注、质检、LLM 预标注与级联校准（pnpm Monorepo）。
- **技术栈**：TypeScript、Hono、Drizzle ORM（SQLite/D1 与 PostgreSQL 双方言）、Vue 3 + Pinia + Vue I18n、Vitest、Node.js `>=22.12`。
- **目录结构**：
  - `packages/core`：共享领域模型、SQLite（`drizzle/`）与 PG（`drizzle-pg/`）Schema、Hono 路由（`packages/core/src/routes/`）
  - `packages/worker`：Cloudflare Workers + D1 + Queue 宿主
  - `packages/server`：Node.js + SQLite / PostgreSQL 宿主
  - `packages/web`：Vue 3 评估工作台
  - `packages/api-client` / `packages/cli` / `packages/mcp` / `packages/e2e-mcp`：客户端、CLI、MCP 服务与端到端测试
  - `openspec/specs/`：基线规格文档（Living Specs）
- **常用构建与测试命令**：
  - 各包测试：`pnpm -r test`（注：根 `package.json` 无 `test` 脚本，需用 `-r` 或 `--filter`）
  - 构建 PG 版本与迁移校验：`pnpm build:pg`
  - 客户端边界检查：`pnpm check:client-boundary`
  - MCP 端到端测试：`pnpm e2e:mcp`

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
