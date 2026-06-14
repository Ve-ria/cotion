import { appendFile } from "node:fs/promises";
import type { ArtifactEvent, RunSummary } from "./runlog.js";

export function formatSummary(runs: RunSummary[]): string {
  const lines = ["## Cotion Result", ""];
  for (const run of runs) {
    const workflowName = run.workflowInfo?.name ?? run.workflow;
    lines.push(`### ${workflowName}`);
    lines.push("");
    if (run.workflowInfo?.description) lines.push(`- Description: ${run.workflowInfo.description}`);
    lines.push(`- Workflow: ${run.workflow}`);
    lines.push(`- Status: ${run.status.status}`);
    lines.push(`- Run ID: ${run.runId}`);
    lines.push(`- Run log: ${run.runLog}`);
    lines.push(`- Result: ${run.result.result}`);

    const artifacts = run.artifacts ?? [];
    if (artifacts.length) {
      lines.push("- Artifacts:");
      for (const artifact of artifacts) lines.push(`  - ${formatArtifact(artifact)}`);
    } else {
      lines.push("- Artifacts: None");
    }

    const suggestions = run.status.suggestions ?? [];
    if (suggestions.length) {
      lines.push("- Suggestions:");
      for (const item of suggestions) lines.push(`  - ${item}`);
    } else {
      lines.push("- Suggestions: None");
    }
    lines.push("");
  }
  return lines.join("\n");
}

function formatArtifact(artifact: ArtifactEvent): string {
  const target = artifact.url
    ? `[${artifact.url}](${artifact.url})`
    : artifact.path
      ? `\`${artifact.path}\``
      : artifact.value
        ? `\`${artifact.value}\``
        : "No value";
  const summary = artifact.summary ? ` — ${artifact.summary}` : "";
  return `**${artifact.name}**: ${target}${summary}`;
}

export async function writeSummary(runs: RunSummary[]): Promise<void> {
  const summary = formatSummary(runs);
  const target = process.env.GITHUB_STEP_SUMMARY;
  if (target) await appendFile(target, summary + "\n", "utf8");
  else console.log(summary);
}
