import { readFile } from "node:fs/promises";

export type MessageEvent = {
  type: "message";
  role?: "assistant" | "system" | string;
  content: string;
};

export type ArtifactEvent = {
  type: "artifact";
  name: string;
  value?: string;
  path?: string;
  url?: string;
  summary?: string;
};

export type ResultEvent = {
  type: "result";
  result: string;
  summary?: string;
};

export type StatusEvent = {
  type: "status";
  status: "success" | "error";
  suggestions?: string[];
};

export type RunLog = {
  status: StatusEvent;
  result: ResultEvent;
  artifacts: ArtifactEvent[];
};

export type RunSummary = {
  workflow: string;
  workflowInfo?: WorkflowInfo;
  runId: string;
  runLog: string;
  status: StatusEvent;
  result: ResultEvent;
  artifacts?: ArtifactEvent[];
};

export async function readRunLog(runLog: string): Promise<RunLog> {
  let text = "";
  try {
    text = await readFile(runLog, "utf8");
  } catch {
    return { status: missingStatus(), result: missingResult(`Run log was not created: ${runLog}`), artifacts: [] };
  }

  const statuses: StatusEvent[] = [];
  const results: ResultEvent[] = [];
  const artifacts: ArtifactEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const event = JSON.parse(trimmed);
      if (event?.type === "status") statuses.push(normalizeStatus(event));
      if (event?.type === "result") results.push(normalizeResult(event));
      if (event?.type === "artifact") artifacts.push(normalizeArtifact(event));
    } catch {
      // Ignore malformed lines. The final status protocol is what matters.
    }
  }

  return {
    status: statuses.at(-1) ?? missingStatus(),
    result: results.at(-1) ?? legacyStatusResult(statuses.at(-1)) ?? missingResult("Cotion run ended without a result event."),
    artifacts,
  };
}

export async function readFinalStatus(runLog: string): Promise<StatusEvent> {
  return (await readRunLog(runLog)).status;
}

function normalizeStatus(value: any): StatusEvent {
  return {
    type: "status",
    status: value.status === "success" ? "success" : "error",
    suggestions: Array.isArray(value.suggestions) ? value.suggestions.map(String) : [],
  };
}

function normalizeResult(value: any): ResultEvent {
  return {
    type: "result",
    result: typeof value.result === "string" ? value.result : typeof value.value === "string" ? value.value : "No result provided.",
    summary: typeof value.summary === "string" ? value.summary : undefined,
  };
}

function normalizeArtifact(value: any): ArtifactEvent {
  return {
    type: "artifact",
    name: typeof value.name === "string" ? value.name : "artifact",
    value: typeof value.value === "string" ? value.value : undefined,
    path: typeof value.path === "string" ? value.path : undefined,
    url: typeof value.url === "string" ? value.url : undefined,
    summary: typeof value.summary === "string" ? value.summary : undefined,
  };
}

function legacyStatusResult(value: any): ResultEvent | undefined {
  if (typeof value?.result !== "string") return undefined;
  return { type: "result", result: value.result };
}

function missingStatus(): StatusEvent {
  return {
    type: "status",
    status: "error",
    suggestions: ["Ensure the workflow writes final Cotion result and status JSON lines to COTION_RUN_LOG."],
  };
}

function missingResult(result: string): ResultEvent {
  return { type: "result", result };
}
import type { WorkflowInfo } from "./workflow.js";
