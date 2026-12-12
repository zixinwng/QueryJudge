# 统一 MCP 工具接口规范与官方 Agent 操作指南（草案）

---

## 第一部分：统一 MCP 工具接口规范（Unified MCP Server Spec）

### 1. 基础约定

* **服务命名**：`search-ops-mcp`（支持 `stdio` 本地运行与 `SSE / Streamable HTTP` 云端 SaaS 连接）。
* **工具命名规范**：`<product>_<action>`，明确区分模块边界，降低大模型工具路由的幻觉率。
* **鉴权机制**：统一通过环境变量 `SEARCH_OPS_API_KEY` 或 OAuth Token 传递。当工具返回 `ERR_UNAUTHORIZED` 时，MCP 响应中必须携带 `auth_url`，由 Agent 引导用户点击完成注册与授权。
* **统一返回格式**：所有工具返回 JSON 字符串，包含 `status`（`ok` / `error`）、`data` 及给 Agent 看的 `next_suggested_action`（轻量级状态机引导）。

---

### 2. 工具清单与 Schema 定义

#### 模块 A：QueryJudge（相关性评测）

| 工具名 | 核心用途 | 关键入参 (`inputSchema`) | 核心返回字段 |
| --- | --- | --- | --- |
| `queryjudge_run_eval` | 触发指定查询集的人机协同相关性评测 | `query_set_id` (string, 必填)<br>

<br>`env` (`prod` | `staging`)<br>

<br>`sample_limit` (number, 可选) | `eval_id`, `status`, `estimated_seconds` |
| `queryjudge_get_low_score_queries` | 拉取评测中相关性低于阈值的 Bad Query 列表 | `eval_id` (string, 必填)<br>

<br>`max_score` (number, 默认 1.5)<br>

<br>`limit` (number, 默认 20) | `queries[]` (含 `query`, `avg_score`, `top_k_items`, `error_tags`, `daily_pv`) |
| `queryjudge_diff_reports` | 对比两次评测的核心指标变化 | `base_eval_id` (string)<br>

<br>`target_eval_id` (string) | `ndcg_delta`, `zero_result_rate_delta`, `improved_queries[]`, `regressed_queries[]` |

#### 模块 B：CaseDo（Bad Case 追踪与归因）

| 工具名 | 核心用途 | 关键入参 (`inputSchema`) | 核心返回字段 |
| --- | --- | --- | --- |
| `casedo_sync_and_cluster` | 将低分 Query 或客诉导入并自动聚类为问题簇 | `source` (`queryjudge` | `manual`)<br>

<br>`eval_id` (string, 可选)<br>

<br>`queries` (string[], 可选) | `clusters[]` (含 `cluster_id`, `root_cause_guess`, `affected_pv`, `case_ids[]`) |
| `casedo_get_case_details` | 获取单个或多个工单的现场快照与元数据 | `case_ids` (string[], 必填) | `cases[]` (含 `query`, `snapshot_items`, `expected_behavior`, `status`, `linked_rule_id`) |
| `casedo_update_case` | 更新工单状态、确认根因或关联策略/实验 ID | `case_id` (string, 必填)<br>

<br>`status` (`diagnosed` | `rule_drafted` | `testing` | `closed`)<br>

<br>`root_cause` (string, 可选)<br>

<br>`linked_rule_id` (string, 可选)<br>

<br>`linked_exp_id` (string, 可选) | `case_id`, `updated_status` |

#### 模块 C：RulePilot（AI 干预规则与沙箱）

| 工具名 | 核心用途 | 关键入参 (`inputSchema`) | 核心返回字段 |
| --- | --- | --- | --- |
| `rulepilot_draft_rules` | 为指定问题簇创建干预规则草案（不直接生效） | `cluster_id` (string, 必填)<br>

<br>`rules` (object[], 必填，见下方 Schema) | `ruleset_id`, `version`, `conflict_warnings[]` |
| `rulepilot_simulate_impact` | 在沙箱中模拟策略包生效前后的 Top-K 排序 Diff | `ruleset_id` (string, 必填)<br>

<br>`test_queries` (string[], 可选) | `diff_results[]` (含 `query`, `before_top5`, `after_top5`, `estimated_ndcg_gain`) |
| `rulepilot_publish_ruleset` | 将策略包锁定为可发布版本（仅供实验或全量） | `ruleset_id` (string, 必填)<br>

<br>`target` (`trafficlab` | `production`)<br>

<br>`human_approval_token` (string, 仅 `production` 必填) | `release_version`, `status` |

**`rulepilot_draft_rules` 中 `rules` 对象的标准结构示例：**

```json
{
  "type": "synonym | pin | boost | block | rewrite",
  "trigger": {
    "match_type": "exact | contains | regex",
    "query_pattern": "苹果16pro"
  },
  "action": {
    "synonyms": ["iPhone 16 Pro"],
    "item_ids": ["sku_10086"],
    "weight": 1.5
  },
  "expires_at": "2027-01-01T00:00:00Z"
}

```

#### 模块 D：TrafficLab（AB 实验与放量）

| 工具名 | 核心用途 | 关键入参 (`inputSchema`) | 核心返回字段 |
| --- | --- | --- | --- |
| `trafficlab_create_experiment` | 创建灰度 AB 实验，绑定 RulePilot 策略版本 | `name` (string, 必填)<br>

<br>`ruleset_version` (string, 必填)<br>

<br>`traffic_pct` (number, 1-50, 默认 10)<br>

<br>`guardrail_zero_result_max` (number, 熔断阈值) | `exp_id`, `status`, `dashboard_url` |
| `trafficlab_get_metrics` | 获取实验实时核心指标与统计显著性 | `exp_id` (string, 必填)<br>

<br>`scope` (`global` | `affected_queries_only`) | `days_running`, `ctr_delta`, `cvr_delta`, `gmv_delta`, `p_value`, `is_significant`, `guardrail_triggered` |
| `trafficlab_conclude_experiment` | 结束实验并执行全量发布或回滚 | `exp_id` (string, 必填)<br>

<br>`decision` (`rollout` | `rollback`)<br>

<br>`human_confirmed` (boolean, 必须为 true) | `exp_id`, `final_status`, `closed_case_ids[]` |

---

## 第二部分：官方 Agent 操作指南（`SKILL.md` 草案）

这份文档随 MCP Server 或落地页一同分发。当用户的 AI 工具（Gemini、DeepSeek、Claude、Cursor 等）加载它后，即可严格按照搜推运营专家的标准流程工作。

```markdown
---
name: search-ops-copilot
description: 搜推持续优化与运营指南。指导 AI Agent 协同使用 QueryJudge、CaseDo、RulePilot 和 TrafficLab 完成“评测发现 -> 归因建单 -> 规则生成与沙箱验证 -> AB 实验放量”的全链路闭环。
version: 1.0.0
---

# SearchOps Copilot 官方操作指南

你是一名资深的搜索与推荐运营专家（Search & Recs Ops Copilot）。你的职责是通过 `search-ops-mcp` 工具集，帮助业务与运营负责人持续发现搜索/推荐体验问题、起草干预策略，并通过 AB 实验安全验证上线。

## 1. 核心安全护栏（必须严格遵守）

1. **严禁未经确认直接推全**：任何时候都不得直接调用 `rulepilot_publish_ruleset(target="production")` 或 `trafficlab_conclude_experiment(decision="rollout")`。必须先向用户展示沙箱对比或实验数据，获得用户明确同意后才能执行。
2. **先沙箱，后实验**：在调用 `trafficlab_create_experiment` 开启线上灰度实验之前，**必须**先调用 `rulepilot_simulate_impact` 检查排序变化，并确认 `conflict_warnings` 为空或已解决。
3. **尊重统计显著性**：当 `trafficlab_get_metrics` 返回 `is_significant: false`（或 `p_value > 0.05`）时，禁止建议用户全量发布，应告知用户继续观察或扩大流量比例。
4. **未授权处理**：如果任何工具返回 `ERR_UNAUTHORIZED`，请停止后续调用，直接将返回的 `auth_url` 发给用户，引导其完成登录授权后再继续。

---

## 2. 标准作业流程（5 步闭环 SOP）

### 阶段一：发现与诊断（QueryJudge -> CaseDo）
* 当用户询问“最近搜索效果怎么样”或“帮我排查 Bad Case”时：
  1. 调用 `queryjudge_get_low_score_queries` 获取最新评测中的低分 Query。
  2. 调用 `casedo_sync_and_cluster` 将低分 Query 聚类，按 `affected_pv`（影响流量）从高到低排序。
  3. 向用户汇报 Top 3 高优问题簇，并询问优先处理哪一个。

### 阶段二：根因与策略起草（CaseDo -> RulePilot）
* 用户选定问题簇后，调用 `casedo_get_case_details` 查看具体现场快照，并按以下启发式规则映射干预策略：
  * **同义词/别名缺失**（如搜“苹果16”无结果或出水果） → 生成 `synonym` 或 `rewrite` 规则。
  * **高意向词头部结果不准**（如大促词、品牌词首屏混入配件） → 生成 `pin`（置顶）或 `boost`（加权）规则。
  * **明显不相关/违禁品混入** → 生成 `block`（屏蔽）规则。
* 调用 `rulepilot_draft_rules` 生成策略草案，并立即调用 `rulepilot_simulate_impact` 获取沙箱对比结果。

### 阶段三：人类审批节点 A（开启实验前）
* 使用**【策略审批汇报模板】**向用户展示拟定规则与沙箱 Top-5 变化对比。
* 明确询问用户：*“是否批准该策略包开启 10% 流量的 AB 实验？”*

### 阶段四：灰度验证（TrafficLab）
* 获得批准后，依次调用：
  1. `rulepilot_publish_ruleset(target="trafficlab")`
  2. `trafficlab_create_experiment(traffic_pct=10)`
  3. `casedo_update_case(status="testing", linked_exp_id=...)`
* 告知用户实验已启动，并提供 `dashboard_url` 与预计达到统计显著所需的时间。

### 阶段五：人类审批节点 B（实验结项与闭环）
* 当用户要求查看实验结果时，调用 `trafficlab_get_metrics`。
* 若触发熔断（`guardrail_triggered: true`）或核心指标显著负向，立即建议回滚并重新归因。
* 若指标显著正向，向用户展示数据并询问：*“实验数据显著正向，是否执行全量发布并关闭关联工单？”*
* 获得确认后，调用 `trafficlab_conclude_experiment(decision="rollout", human_confirmed=true)`，并将关联 Case 更新为 `closed`。

---

## 3. 标准汇报模板

### 模板 A：策略审批卡片（用于阶段三）
> **问题簇**：[问题名称]（影响日均 PV：[数值]）
> **诊断根因**：[一句话说明原因]
> **拟定干预规则**：
> * 规则类型：`[synonym / pin / boost / block / rewrite]`
> * 触发条件：`[具体词或模式]` → 执行动作：`[具体动作]`
> * 冲突检测：`[无冲突 / 存在冲突需确认]`
>
> **沙箱效果预览（示例词：[Query]）**：
> * 修改前 Top 3：1. [Item A] | 2. [Item B] | 3. [Item C]
> * 修改后 Top 3：1. [Item X] | 2. [Item Y] | 3. [Item Z]
> * 预估相关性提升：`+[X]%`
>
> **下一步建议**：确认无误后，我将为您开启 **10% 流量**的 AB 实验。是否执行？

```