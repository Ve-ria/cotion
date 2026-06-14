import React, { useMemo, useRef, useState } from "react";
import { Box, Text, render, useApp, useInput } from "ink";
import SelectInput from "ink-select-input";
import TextInput from "ink-text-input";
import fg from "fast-glob";
import { loadConfig } from "./config.js";
import { runWorkflowStream } from "./run.js";
import { readWorkflowInfo, type WorkflowInfo } from "./workflow.js";

type TuiOptions = { cwd?: string };
type Screen = "select" | "request" | "running" | "result";

type RunView = {
  status: "idle" | "running" | "success" | "error";
  result?: string;
  artifacts: { name: string; target: string; summary?: string }[];
  output: string[];
  events: string[];
};

export async function tui(options: TuiOptions = {}): Promise<void> {
  const cwd = options.cwd ?? process.cwd();
  const files = await fg(".cotion/workflows/*.md", { cwd, onlyFiles: true, dot: true });
  const workflows = await Promise.all(files.sort().map((file) => readWorkflowInfo(file, cwd)));
  render(<CotionTui workflows={workflows} cwd={cwd} />);
}

function CotionTui({ workflows, cwd }: { workflows: WorkflowInfo[]; cwd: string }) {
  const { exit } = useApp();
  const [screen, setScreen] = useState<Screen>("select");
  const [selected, setSelected] = useState<WorkflowInfo | undefined>(workflows[0]);
  const [request, setRequest] = useState("");
  const [run, setRun] = useState<RunView>({ status: "idle", artifacts: [], output: [], events: [] });
  const currentRun = useRef<AbortController | undefined>(undefined);

  useInput((input, key) => {
    if (input === "\u0011" || input === "q") {
      currentRun.current?.abort();
      exit();
      return;
    }
    if (screen === "select" && (input === "\u0005" || input === "e")) setScreen("request");
    if (screen === "select" && input === "\r" && selected) void startRun(cwd, selected, request, setRun, setScreen, currentRun);
    if ((screen === "running" || screen === "result") && input === "b") {
      currentRun.current?.abort();
      setScreen("select");
    }
    if (key.escape) {
      currentRun.current?.abort();
      setScreen("select");
    }
  });

  return (
    <Box flexDirection="column" paddingX={1}>
      <Header />
      {screen === "select" && <WorkflowSelect workflows={workflows} selected={selected} request={request} onSelect={setSelected} />}
      {screen === "request" && <RequestEditor value={request} onChange={setRequest} onSubmit={() => setScreen("select")} />}
      {screen === "running" && <RunPanel workflow={selected} request={request} run={run} />}
      {screen === "result" && <RunPanel workflow={selected} request={request} run={run} />}
      <Footer screen={screen} />
    </Box>
  );
}

function Header() {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text color="cyan" bold>Cotion</Text>
      <Text color="gray">AI based workflow tools</Text>
    </Box>
  );
}

function WorkflowSelect({ workflows, selected, request, onSelect }: {
  workflows: WorkflowInfo[];
  selected?: WorkflowInfo;
  request: string;
  onSelect: (workflow: WorkflowInfo) => void;
}) {
  const items = useMemo(() => workflows.map((workflow) => ({
    label: `${workflow.name.padEnd(18)} ${workflow.description ?? workflow.file}`,
    value: workflow.file,
  })), [workflows]);

  const byFile = useMemo(() => new Map(workflows.map((workflow) => [workflow.file, workflow])), [workflows]);

  return (
    <Box flexDirection="column">
      <Text bold>Workflows</Text>
      {workflows.length ? (
        <SelectInput
          items={items}
          initialIndex={Math.max(0, workflows.findIndex((workflow) => workflow.file === selected?.file))}
          onHighlight={(item) => onSelect(byFile.get(item.value)!)}
          onSelect={(item) => onSelect(byFile.get(item.value)!)}
        />
      ) : (
        <Text color="yellow">No workflows found in .cotion/workflows.</Text>
      )}
      <Box marginTop={1} flexDirection="column">
        <Text bold>Request</Text>
        <Text color={request ? "white" : "gray"}>{request || "none, press Ctrl+E to add one"}</Text>
      </Box>
    </Box>
  );
}

function RequestEditor({ value, onChange, onSubmit }: { value: string; onChange: (value: string) => void; onSubmit: () => void }) {
  return (
    <Box flexDirection="column">
      <Text bold>User Requested</Text>
      <Text color="gray">This text is appended before the final Follow instruction in the agent prompt.</Text>
      <Box marginTop={1}>
        <Text color="cyan">› </Text>
        <TextInput value={value} onChange={onChange} onSubmit={onSubmit} />
      </Box>
    </Box>
  );
}

function RunPanel({ workflow, request, run }: { workflow?: WorkflowInfo; request: string; run: RunView }) {
  return (
    <Box flexDirection="column">
      <Text bold>{workflow?.name ?? "workflow"}</Text>
      <Text>Status: <StatusText status={run.status} /></Text>
      <Text color="gray">Request: {request || "none"}</Text>
      <Box marginTop={1} flexDirection="column">
        <Text bold>Events</Text>
        {run.events.length ? run.events.map((line, index) => <Text key={index}>{line}</Text>) : <Text color="gray">waiting...</Text>}
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text bold>Agent output</Text>
        {run.output.length ? run.output.map((line, index) => <Text key={index}>{line}</Text>) : <Text color="gray">none</Text>}
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text bold>Result</Text>
        <Text>{run.result ?? "pending..."}</Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text bold>Artifacts</Text>
        {run.artifacts.length ? run.artifacts.map((artifact) => (
          <Text key={artifact.name}><Text color="green">{artifact.name}</Text>: {artifact.target}{artifact.summary ? ` — ${artifact.summary}` : ""}</Text>
        )) : <Text color="gray">pending...</Text>}
      </Box>
    </Box>
  );
}

function StatusText({ status }: { status: RunView["status"] }) {
  const color = status === "success" ? "green" : status === "error" ? "red" : status === "running" ? "yellow" : "gray";
  return <Text color={color}>{status}</Text>;
}

function Footer({ screen }: { screen: Screen }) {
  const help = screen === "select" ? "↑/↓ select   Enter run   Ctrl+E edit request   Ctrl+Q quit" : screen === "request" ? "enter save   esc back   Ctrl+Q quit" : "b back   Ctrl+Q quit";
  return <Box marginTop={1}><Text color="gray">{help}</Text></Box>;
}

async function startRun(
  cwd: string,
  workflow: WorkflowInfo,
  request: string,
  setRun: (run: RunView | ((run: RunView) => RunView)) => void,
  setScreen: (screen: Screen) => void,
  currentRun: React.MutableRefObject<AbortController | undefined>,
) {
  currentRun.current?.abort();
  const controller = new AbortController();
  currentRun.current = controller;
  setScreen("running");
  setRun({ status: "running", artifacts: [], output: [], events: [`Starting ${workflow.name} (${workflow.file})...`] });
  try {
    const config = await loadConfig(cwd);
    for await (const event of runWorkflowStream(workflow.file, { cwd, request, config, signal: controller.signal })) {
      if (controller.signal.aborted) break;
      if (event.type === "start") {
        appendEvent(setRun, `Run ID: ${event.runId}`);
        appendEvent(setRun, `Run log: ${event.runLog}`);
      }
      if (event.type === "agent-output") appendOutput(setRun, cleanChunk(event.chunk));
      if (event.type === "runlog-event") applyRunLogEvent(setRun, event.event);
      if (event.type === "summary") {
        setRun((run) => ({
          ...run,
          status: event.summary.status.status,
          result: event.summary.result.result,
          artifacts: (event.summary.artifacts ?? []).map((artifact) => ({
            name: artifact.name,
            target: artifact.url ?? artifact.path ?? artifact.value ?? "",
            summary: artifact.summary,
          })),
        }));
        setScreen("result");
      }
      if (event.type === "exit") {
        setRun((run) => run.status === "running" ? { ...run, status: event.code === 0 ? "success" : "error", result: run.result ?? `Agent exited with code ${event.code ?? "unknown"}.` } : run);
        appendEvent(setRun, `Agent exited with code ${event.code ?? "unknown"}`);
      }
    }
  } catch (error: any) {
    if (!controller.signal.aborted) {
      setRun((run) => ({ ...run, status: "error", result: String(error?.message ?? error) }));
      setScreen("result");
    }
  } finally {
    if (currentRun.current === controller) currentRun.current = undefined;
  }
}

function appendEvent(setRun: (run: RunView | ((run: RunView) => RunView)) => void, text: string) {
  appendLines(setRun, "events", text, 8);
}

function appendOutput(setRun: (run: RunView | ((run: RunView) => RunView)) => void, text: string) {
  appendLines(setRun, "output", text, 8);
}

function appendLines(setRun: (run: RunView | ((run: RunView) => RunView)) => void, field: "events" | "output", text: string, max: number) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return;
  setRun((run) => ({ ...run, [field]: [...run[field], ...lines].slice(-max) }));
}

function applyRunLogEvent(setRun: (run: RunView | ((run: RunView) => RunView)) => void, event: any) {
  if (event?.type === "result") {
    setRun((run) => ({ ...run, result: String(event.result ?? event.value ?? "") }));
    appendEvent(setRun, "Result event received");
  }
  if (event?.type === "status") {
    setRun((run) => ({ ...run, status: event.status === "success" ? "success" : "error" }));
    appendEvent(setRun, `Status event received: ${event.status === "success" ? "success" : "error"}`);
  }
  if (event?.type === "artifact") {
    setRun((run) => ({
      ...run,
      artifacts: [...run.artifacts, { name: String(event.name ?? "artifact"), target: String(event.url ?? event.path ?? event.value ?? ""), summary: event.summary }],
    }));
    appendEvent(setRun, `Artifact event received: ${String(event.name ?? "artifact")}`);
  }
}

function cleanChunk(chunk: string): string {
  return chunk.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").slice(0, 500);
}
