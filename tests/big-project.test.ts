import { chmod, cp, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execa } from "execa";
import { describe, expect, it } from "vitest";

const fixture = join(process.cwd(), "tests", "fixtures", "big-project");
const cli = join(process.cwd(), "src", "cli.ts");
const tsx = join(process.cwd(), "node_modules", ".bin", "tsx");

it("runs a large project with many workflows and renders per-workflow summaries", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-big-project-"));
  await cp(fixture, cwd, { recursive: true });

  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { basename } from 'node:path';

const workflow = process.env.COTION_WORKFLOW;
const name = basename(workflow, '.md');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({
  type: 'message',
  role: 'assistant',
  content: 'running ' + name,
}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({
  type: 'artifact',
  name: name + '-summary',
  value: name + ' completed',
  summary: 'Mocked deliverable for ' + name,
}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({
  type: 'result',
  result: name === 'security' ? '1 medium risk found' : name + ' ok',
}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({
  type: 'status',
  status: name === 'security' ? 'error' : 'success',
  suggestions: name === 'security' ? ['Review secret handling before release'] : [],
}) + '\\n');
`);
  await chmod(mockCodex, 0o755);

  const result = await execa(tsx, [cli, "run", "--codex-bin", mockCodex], { cwd, reject: false });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toContain("### architecture-review");
  expect(result.stdout).toContain("- Description: Review module boundaries and architecture risks.");
  expect(result.stdout).toContain("- Workflow: .cotion/workflows/architecture.md");
  expect(result.stdout).toContain("### security-audit");
  expect(result.stdout).toContain("- Status: error");
  expect(result.stdout).toContain("- Result: 1 medium risk found");
  expect(result.stdout).toContain("  - Review secret handling before release");
  expect(result.stdout).toContain("### release-readiness");
  expect(result.stdout).toContain("**release-summary**: `release completed` — Mocked deliverable for release");
  expect(result.stdout.match(/^### /gm)).toHaveLength(10);
});
