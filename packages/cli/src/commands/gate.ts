import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type {
  GateCreateBody,
  GateMode,
  GateRecord,
  QueryJudgeClient,
} from "@queryjudge/api-client";
import type { GateFlags } from "../args.js";
import { EXIT_OK, RuntimeError, UsageError } from "../errors.js";
import { pollUntil } from "../poll.js";

/** Inputs shared by the `gate` subcommands. */
export interface GateCommandOptions {
  client: QueryJudgeClient;
  flags: GateFlags;
  json: boolean;
  timeoutMs: number;
  intervalMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  stdout: (text: string) => void;
}

const GATE_EXIT_PASS = 0;
const GATE_EXIT_FAIL = 1;
const GATE_EXIT_INCONCLUSIVE = 2;

/** Runs `qj gate <run|status>`. */
export async function runGate(
  args: string[],
  options: GateCommandOptions,
): Promise<number> {
  assertGateInvocation(args);
  const [action, ...rest] = args;
  switch (action) {
    case "run":
      return runGateCreate(rest, options);
    case "status":
      return showGateStatus(rest, options);
    default:
      throw new UsageError(`未知 gate 子命令: ${action}`);
  }
}

const GATE_ACTIONS = new Set(["run", "status"]);

/** Validates the subcommand word and positional shape before config resolution. */
export function assertGateInvocation(args: string[]): void {
  const [action, ...rest] = args;
  if (action === undefined) {
    throw new UsageError("gate 需要子命令: run, status。");
  }
  if (!GATE_ACTIONS.has(action)) {
    throw new UsageError(`未知 gate 子命令: ${action}`);
  }
  if (action === "run") {
    if (rest.length > 0) {
      throw new UsageError(`多余的参数: ${rest.join(" ")}`);
    }
    return;
  }
  const id = rest[0]?.trim();
  if (id === undefined || id === "") {
    throw new UsageError("需要 <gate-run-id>。");
  }
  if (rest.length > 1) {
    throw new UsageError(`多余的参数: ${rest.slice(1).join(" ")}`);
  }
}

function parseMode(raw: string): GateMode {
  if (raw !== "fast_llm" && raw !== "hybrid_async") {
    throw new UsageError("--mode 必须是 fast_llm 或 hybrid_async");
  }
  return raw;
}

/** Reads the replay file and applies the CLI's mode override. A missing
 *  idempotency key is derived from the file content so retries replay the
 *  same gate instead of creating a new one. */
function readReplayFile(path: string, mode: GateMode): GateCreateBody {
  let rawText: string;
  try {
    rawText = readFileSync(path, "utf8");
  } catch (error) {
    throw new UsageError(
      `无法读取 --file ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new UsageError("--file 必须是有效的 JSON。");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new UsageError("--file JSON 必须是对象。");
  }

  const body: Record<string, unknown> = { ...(parsed as Record<string, unknown>), mode };
  if (typeof body.idempotency_key !== "string" || body.idempotency_key.trim() === "") {
    body.idempotency_key = `cli-${createHash("sha256").update(rawText).digest("hex")}`;
  }
  if (Array.isArray(body.queries) && body.queries.length === 0) {
    throw new UsageError("--file 需要至少一个 queries 条目。");
  }
  return body as unknown as GateCreateBody;
}

function verdictExitCode(record: GateRecord): number {
  switch (record.verdict) {
    case "pass":
      return GATE_EXIT_PASS;
    case "fail":
      return GATE_EXIT_FAIL;
    case "inconclusive":
      return GATE_EXIT_INCONCLUSIVE;
    default:
      return GATE_EXIT_INCONCLUSIVE;
  }
}

function emitRun(options: GateCommandOptions, record: GateRecord): void {
  if (options.json) {
    options.stdout(
      `${JSON.stringify({
        gate_run_id: record.gate_run_id,
        status: record.status,
        verdict: record.verdict,
      })}\n`,
    );
    return;
  }
  const verdict =
    record.verdict === null ? "" : ` verdict=${record.verdict}`;
  options.stdout(`gate ${record.gate_run_id} ${record.status}${verdict}\n`);
}

function waitForGate(
  options: GateCommandOptions,
  gateRunId: string,
  deadline: number,
): Promise<GateRecord> {
  return pollUntil<GateRecord>({
    read: () => options.client.gates.get(gateRunId),
    isDone: (record) =>
      record.status === "completed" || record.status === "failed",
    describe: (record) => `gate ${record.gate_run_id} 状态 ${record.status}`,
    timeoutMs: Math.max(0, deadline - options.now()),
    intervalMs: options.intervalMs,
    now: options.now,
    sleep: options.sleep,
  });
}

async function runGateCreate(
  args: string[],
  options: GateCommandOptions,
): Promise<number> {
  if (args.length > 0) {
    throw new UsageError(`多余的参数: ${args.join(" ")}`);
  }
  const project = options.flags.project?.trim();
  if (project === undefined || project === "") {
    throw new UsageError("gate run 需要 --project <id>。");
  }
  const file = options.flags.file?.trim();
  if (file === undefined || file === "") {
    throw new UsageError("gate run 需要 --file <replay.json>。");
  }
  if (options.flags.mode === undefined) {
    throw new UsageError("gate run 需要 --mode fast_llm|hybrid_async。");
  }

  const body = readReplayFile(file, parseMode(options.flags.mode));
  const deadline = options.now() + options.timeoutMs;

  let record = await options.client.gates.create(project, body);
  if (options.flags.wait === true && record.status !== "completed" && record.status !== "failed") {
    record = await waitForGate(options, record.gate_run_id, deadline);
  }

  if (record.status === "failed") {
    throw new RuntimeError(
      `门禁 ${record.gate_run_id} 执行失败${record.error_code ? `: ${record.error_code}` : ""}`,
    );
  }

  emitRun(options, record);
  return record.status === "completed" ? verdictExitCode(record) : EXIT_OK;
}

async function showGateStatus(
  args: string[],
  options: GateCommandOptions,
): Promise<number> {
  const gateRunId = args[0]?.trim();
  if (gateRunId === undefined || gateRunId === "") {
    throw new UsageError("需要 <gate-run-id>。");
  }
  const record = await options.client.gates.get(gateRunId);
  if (options.json) {
    options.stdout(`${JSON.stringify(record)}\n`);
  } else {
    const verdict = record.verdict ?? "-";
    const failed =
      record.failed_checks.length === 0
        ? ""
        : ` failed=${record.failed_checks.join(",")}`;
    options.stdout(
      `gate ${record.gate_run_id} ${record.status} verdict=${verdict} ruleset=${record.source_ref.ruleset_version}${failed}\n`,
    );
  }
  return EXIT_OK;
}
