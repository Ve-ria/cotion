import { access, mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import fg from "fast-glob";
import { execa } from "execa";
import { loadConfig, type CotionConfig } from "./config.js";
import { readRunLog, type ArtifactEvent, type ResultEvent, type RunSummary, type StatusEvent } from "./runlog.js";
import { writeSummary } from "./summary.js";
import { readWorkflowInfo } from "./workflow.js";

export type RunOptions = { agentBin?: string; codexBin?: string; cwd?: string; request?: string; signal?: AbortSignal };

export type RunStreamEvent =
  | { type: "start"; workflow: string; runId: string; runLog: string }
  | { type: "agent-output"; chunk: string }
  | { type: "runlog-event"; event: any }
  | { type: "summary"; summary: RunSummary }
  | { type: "exit"; code: number | null };

export async function run(workflow?: string, options: RunOptions = {}): Promise<number> {
  const cwd = options.cwd ?? process.cwd();
  const workflows = await resolveWorkflows(workflow, cwd);
  if (!workflows.length) throw new Error(workflow ? `Workflow not found: ${workflow}` : "No workflow files found.");
  const config = await loadConfig(cwd);

  await mkdir(resolveRunsDir(cwd), { recursive: true });

  const settled = await Promise.allSettled(workflows.map((file) => runOne(file, options.agentBin ?? options.codexBin, cwd, config, options.request)));
  const summaries = settled.map((result, index): RunSummary => {
    if (result.status === "fulfilled") return result.value;
    const workflowFile = workflows[index]!;
    const runId = createRunId(workflowFile);
    return {
      workflow: workflowFile,
      workflowInfo: { file: workflowFile, name: workflowFile },
      runId,
      runLog: join(resolveRunsDir(cwd), `${runId}.jsonl`),
      status: { type: "status", status: "error", suggestions: [] },
      result: { type: "result", result: String(result.reason?.message ?? result.reason) },
      artifacts: [],
    };
  });

  await writeSummary(summaries);
  return summaries.some((item) => item.status.status === "error") ? 1 : 0;
}

async function runOne(workflowFile: string, agentBin: string | undefined, cwd: string, config: CotionConfig, request?: string): Promise<RunSummary> {
  let summary: RunSummary | undefined;
  for await (const event of runWorkflowStream(workflowFile, { agentBin, cwd, config, request })) {
    if (event.type === "agent-output") process.stdout.write(event.chunk);
    if (event.type === "summary") summary = event.summary;
  }
  if (!summary) throw new Error(`Workflow ended without summary: ${workflowFile}`);
  return summary;
}

export async function* runWorkflowStream(workflowFile: string, options: RunOptions & { config?: CotionConfig } = {}): AsyncGenerator<RunStreamEvent> {
  const cwd = options.cwd ?? process.cwd();
  const config = options.config ?? await loadConfig(cwd);
  await mkdir(resolveRunsDir(cwd), { recursive: true });

  const runId = createRunId(workflowFile);
  const runLog = join(resolveRunsDir(cwd), `${runId}.jsonl`);
  const adapter = config.adapter ?? {};
  const prompt = createPrompt(workflowFile, options.request);
  const invocation = createAdapterInvocation(adapter, prompt, options.agentBin ?? options.codexBin);

  yield { type: "start", workflow: workflowFile, runId, runLog };

  const child = execa(invocation.bin, invocation.args, {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    all: true,
    detached: process.platform !== "win32",
    reject: false,
    env: compactEnv({
      COTION_RUN_ID: runId,
      COTION_RUN_LOG: runLog,
      COTION_WORKFLOW: workflowFile,
      ...invocation.env,
    }),
  });

  let childExited = false;
  let abortRequested = false;
  const abortChild = () => {
    abortRequested = true;
    if (!childExited) killChildTree(child, "SIGTERM");
  };
  if (options.signal?.aborted) abortChild();
  else options.signal?.addEventListener("abort", abortChild, { once: true });

  let exitCode: number | null = null;
  try {
    const runlogWatcher = watchRunLog(runLog, () => childExited || abortRequested);
    const events = mergeStreams([
      streamProcess(child),
      runlogWatcher,
    ]);

    for await (const event of events) {
      if (event.type === "exit") {
        exitCode = event.code;
        childExited = true;
      }
      yield event;
    }

    if (!abortRequested) yield { type: "summary", summary: await summarizeRun(workflowFile, cwd, runId, runLog, child) };
    yield { type: "exit", code: exitCode };
  } finally {
    options.signal?.removeEventListener("abort", abortChild);
    if (!childExited) killChildTree(child, "SIGTERM");
  }
}

function killChildTree(child: any, signal: NodeJS.Signals): void {
  if (process.platform !== "win32" && typeof child.pid === "number") {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall back to killing the direct child below.
    }
  }
  child.kill(signal);
}

function createPrompt(workflowFile: string, request?: string): string {
  return `You are running under Cotion.

The Cotion run log protocol is mandatory. Before your final answer, append JSONL events to the file at COTION_RUN_LOG. You must write a final status event. If no final status event is written, the workflow is considered failed even if your stdout answer is correct.

Before the final status event, write a result event that states the concise outcome of the workflow. For report-style workflows, write the report as an artifact event before the result event. Use value for short inline reports, path for generated local files, and url only for real reachable URLs.

Before you finish, append the final result JSON line and then the final status JSON line to COTION_RUN_LOG.

${request ? `User requested: ${request}

` : ""}Follow .cotion/cotion.md and ${workflowFile}`;
}

function createAdapterInvocation(adapter: CotionConfig["adapter"] = {}, prompt: string, binOverride?: string): {
  bin: string;
  args: string[];
  env: Record<string, string | undefined>;
} {
  const provider = adapter.provider ?? "codex";
  if (provider === "gemini") return createGeminiInvocation(adapter, prompt, binOverride);
  return createCodexInvocation(adapter, prompt, binOverride);
}

function createCodexInvocation(adapter: CotionConfig["adapter"] = {}, prompt: string, binOverride?: string) {
  const api = adapter.api ?? {};
  return {
    bin: binOverride ?? adapter.bin ?? "codex",
    args: [
      "exec",
      "--skip-git-repo-check",
      "--dangerously-bypass-approvals-and-sandbox",
      "-c",
      `model="${adapter.model ?? "gpt-5.4"}"`,
      "-c",
      'model_provider="router"',
      "-c",
      'model_providers.router.name="Router"',
      "-c",
      `model_providers.router.base_url="${api.baseUrl ?? "https://api.openai.com/v1"}"`,
      "-c",
      'model_providers.router.env_key="OPENAI_API_KEY"',
      "-c",
      'preferred_auth_method="apikey"',
      "-c",
      "disable_response_storage=true",
      prompt,
    ],
    env: {
      OPENAI_API_KEY: api.key ?? process.env.COTION_API_KEY ?? process.env.OPENAI_API_KEY,
    },
  };
}

function createGeminiInvocation(adapter: CotionConfig["adapter"] = {}, prompt: string, binOverride?: string) {
  const api = adapter.api ?? {};
  return {
    bin: binOverride ?? adapter.bin ?? "gemini",
    args: [
      "--prompt",
      prompt,
      "--skip-trust",
      "--approval-mode",
      "yolo",
      "--model",
      adapter.model ?? "gemini-2.5-flash",
    ],
    env: {
      GEMINI_API_KEY: api.key ?? process.env.COTION_API_KEY ?? process.env.GEMINI_API_KEY,
      GOOGLE_GEMINI_BASE_URL: api.baseUrl ?? process.env.COTION_API_BASE_URL ?? process.env.GOOGLE_GEMINI_BASE_URL,
    },
  };
}

function compactEnv(values: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
}

async function summarizeRun(workflowFile: string, cwd: string, runId: string, runLog: string, child: any): Promise<RunSummary> {
  if (!(await exists(runLog))) {
    const childResult = await readChildResult(child);
    return {
      workflow: workflowFile,
      workflowInfo: await readWorkflowInfo(workflowFile, cwd),
      runId,
      runLog,
      status: {
        type: "status",
        status: "error",
        suggestions: ["Ensure the workflow writes final Cotion result and status JSON lines to COTION_RUN_LOG."],
      },
      result: { type: "result", result: summarizeMissingRunLog(childResult) },
      artifacts: childResult.output ? [{ type: "artifact", name: "agent-output", value: truncate(childResult.output), summary: "Agent output captured because no run log was written" }] : [],
    };
  }
  const { status, result, artifacts } = await readRunLog(runLog);
  const workflowInfo = await readWorkflowInfo(workflowFile, cwd);
  return { workflow: workflowFile, workflowInfo, runId, runLog, status, result, artifacts };
}

async function readChildResult(child: any): Promise<{ exitCode?: number | null; output?: string }> {
  try {
    const result = await child;
    return { exitCode: result.exitCode, output: result.all ?? [result.stdout, result.stderr].filter(Boolean).join("\n") };
  } catch (error: any) {
    return { exitCode: error?.exitCode ?? child.exitCode, output: error?.all ?? [error?.stdout, error?.stderr].filter(Boolean).join("\n") };
  }
}

async function* streamProcess(child: any): AsyncGenerator<RunStreamEvent> {
  const streams = [
    child.all ? streamReadable(child.all) : emptyStream<RunStreamEvent>(),
    waitForExit(child),
  ];
  yield* mergeStreams(streams);
}

async function* streamReadable(stream: NodeJS.ReadableStream): AsyncGenerator<RunStreamEvent> {
  for await (const chunk of stream) yield { type: "agent-output", chunk: String(chunk) };
}

async function* waitForExit(child: any): AsyncGenerator<RunStreamEvent> {
  const result = await child;
  yield { type: "exit", code: result.exitCode };
}

async function* watchRunLog(path: string, shouldStop: () => boolean = () => false): AsyncGenerator<RunStreamEvent> {
  let offset = 0;
  while (true) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    let text = "";
    try {
      const { readFile } = await import("node:fs/promises");
      text = await readFile(path, "utf8");
    } catch {
      if (shouldStop()) return;
      continue;
    }
    if (text.length <= offset) {
      if (shouldStop()) return;
      continue;
    }
    const chunk = text.slice(offset);
    offset = text.length;
    for (const line of chunk.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const event = JSON.parse(trimmed);
        yield { type: "runlog-event", event };
        if (event?.type === "status") return;
      } catch {
        // Ignore partial or malformed lines while following.
      }
    }
  }
}

async function* mergeStreams<T>(streams: AsyncIterable<T>[]): AsyncGenerator<T> {
  const readers = streams.map((stream) => stream[Symbol.asyncIterator]());
  const nexts = new Map(readers.map((reader) => [reader, reader.next()]));
  while (nexts.size) {
    const { reader, result } = await Promise.race([...nexts.entries()].map(async ([reader, promise]) => ({ reader, result: await promise })));
    if (result.done) nexts.delete(reader);
    else {
      nexts.set(reader, reader.next());
      yield result.value;
    }
  }
}

async function* emptyStream<T>(): AsyncGenerator<T> {}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function summarizeMissingRunLog(result: { exitCode?: number | null; output?: string }): string {
  const output = result.output?.trim();
  const suffix = output ? ` Output: ${truncate(output)}` : "";
  return `Agent exited with code ${result.exitCode ?? "unknown"} before writing a Cotion run log.${suffix}`;
}

function truncate(value: string, max = 4000): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function resolveRunsDir(cwd: string): string {
  return join(cwd, ".cotion/runs");
}

async function resolveWorkflows(workflow: string | undefined, cwd: string): Promise<string[]> {
  const files = await fg(".cotion/workflows/*.md", { cwd, onlyFiles: true, dot: true });
  if (!workflow) return files.sort();
  const wanted = workflow.endsWith(".md") ? workflow : `${workflow}.md`;
  return files.filter((file) => basename(file) === wanted || file === workflow).sort();
}

function createRunId(workflowFile: string): string {
  const safe = basename(workflowFile, ".md").replace(/[^a-zA-Z0-9_-]/g, "-");
  return `${safe}-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`;
}
