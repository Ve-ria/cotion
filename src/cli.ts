#!/usr/bin/env node
import { cac } from "cac";
import { setup } from "./setup.js";
import { install } from "./install.js";
import { run } from "./run.js";
import { tui } from "./tui.js";
export { config } from "./config.js";

const cli = cac("cotion");

cli.command("setup [project]", "Create .cotion/cotion.md and .cotion/cotion.ts")
  .action(async (project = "newproject") => {
    await setup(project);
  });

cli.command("install <provider>", "Install provider dependencies")
  .action(async (provider) => {
    await install(provider);
  });

cli.command("run [workflow] [...requestParts]", "Run workflow(s)")
  .option("--agent-bin <bin>", "Agent binary path")
  .option("--codex-bin <bin>", "Codex binary path (deprecated; use --agent-bin)")
  .option("--request <text>", "Additional user request to append to the agent prompt")
  .allowUnknownOptions()
  .action(async (workflow, requestParts, options) => {
    const request = [options.request, ...(requestParts ?? [])].filter(Boolean).join(" ").trim() || undefined;
    const code = await run(workflow, { agentBin: options.agentBin ?? options.codexBin, request });
    process.exitCode = code;
  });

cli.command("tui", "Open interactive terminal UI")
  .action(async () => {
    await tui();
  });

cli.help();
cli.version("0.1.0");

try {
  cli.parse();
} catch (error: any) {
  console.error(error?.message ?? error);
  process.exitCode = 1;
}
