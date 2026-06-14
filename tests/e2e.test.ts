import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execa } from "execa";
import { describe, expect, it } from "vitest";

const cli = join(process.cwd(), "src", "cli.ts");
const tsx = join(process.cwd(), "node_modules", ".bin", "tsx");

it("sets up project and runs all workflows with mocked codex", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup", "newproject"], { cwd });

  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'message', role:'assistant', content: process.argv[2]}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'ok'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'success', suggestions:[]}) + '\\n');
`);
  await chmod(mockCodex, 0o755);

  const result = await execa(tsx, [cli, "run", "--codex-bin", mockCodex], { cwd });
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Status: success");
});

it("exits non-zero when workflow status is error", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup"], { cwd });
  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'bad'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'error', suggestions:['fix it']}) + '\\n');
`);
  await chmod(mockCodex, 0o755);
  await expect(execa(tsx, [cli, "run", "fix", "--codex-bin", mockCodex], { cwd })).rejects.toMatchObject({ exitCode: 1 });
});

it("merges codex stdout and stderr into one output stream", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup"], { cwd });
  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
console.error('stderr-line');
console.log('stdout-line');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'ok'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'success', suggestions:[]}) + '\\n');
`);
  await chmod(mockCodex, 0o755);

  const result = await execa(tsx, [cli, "run", "fix", "--codex-bin", mockCodex], { cwd });
  expect(result.stdout).toContain("stdout-line");
  expect(result.stdout).toContain("stderr-line");
  expect(result.stderr).toBe("");
});

it("runs gemini provider with Gemini CLI args and temporary env", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup"], { cwd });
  await writeFile(join(cwd, ".cotion", "cotion.ts"), `
    import { config } from "@syd3ac/cotion";

    export default config({
      adapter: {
        provider: "gemini",
        api: {
          baseUrl: "https://gemini-proxy.test",
          key: "gemini-key",
        },
        model: "gemini-2.5-flash",
      },
    });
  `);

  const mockGemini = join(cwd, "mock-gemini.mjs");
  await writeFile(mockGemini, `#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';
writeFileSync('gemini-invocation.json', JSON.stringify({
  args: process.argv.slice(2),
  env: {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_GEMINI_BASE_URL: process.env.GOOGLE_GEMINI_BASE_URL,
  },
}));
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'ok'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'success', suggestions:[]}) + '\\n');
`);
  await chmod(mockGemini, 0o755);

  await execa(tsx, [cli, "run", "fix", "--agent-bin", mockGemini], { cwd });

  const invocation = JSON.parse(await readFile(join(cwd, "gemini-invocation.json"), "utf8"));
  expect(invocation.args.at(invocation.args.indexOf("--approval-mode") + 1)).toBe("yolo");
  expect(invocation.args.at(invocation.args.indexOf("--model") + 1)).toBe("gemini-2.5-flash");
  expect(invocation.args).toContain("--prompt");
  expect(invocation.args.at(invocation.args.indexOf("--prompt") + 1)).toContain("Follow .cotion/cotion.md and .cotion/workflows/fix.md");
  expect(invocation.env).toEqual({
    GEMINI_API_KEY: "gemini-key",
    GOOGLE_GEMINI_BASE_URL: "https://gemini-proxy.test",
  });
});

it("prompts codex to write the mandatory Cotion run log", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup"], { cwd });
  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';
writeFileSync('prompt.txt', process.argv.at(-1));
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'ok'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'success', suggestions:[]}) + '\\n');
`);
  await chmod(mockCodex, 0o755);

  await execa(tsx, [cli, "run", "fix", "--codex-bin", mockCodex], { cwd });

  const prompt = await import("node:fs/promises").then(({ readFile }) => readFile(join(cwd, "prompt.txt"), "utf8"));
  expect(prompt).toContain("The Cotion run log protocol is mandatory");
  expect(prompt).toContain("write a result event");
  expect(prompt).toContain("append the final result JSON line and then the final status JSON line");
});

it("appends free-form user requests to the agent prompt", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "cotion-e2e-"));
  await execa(tsx, [cli, "setup"], { cwd });
  const mockCodex = join(cwd, "mock-codex.mjs");
  await writeFile(mockCodex, `#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';
writeFileSync('prompt.txt', process.argv.at(-1));
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'result', result:'ok'}) + '\\n');
appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:'status', status:'success', suggestions:[]}) + '\\n');
`);
  await chmod(mockCodex, 0o755);

  await execa(tsx, [cli, "run", "fix", "use", "node", "25", "--codex-bin", mockCodex], { cwd });

  const prompt = await import("node:fs/promises").then(({ readFile }) => readFile(join(cwd, "prompt.txt"), "utf8"));
  expect(prompt).toContain("Follow .cotion/cotion.md and .cotion/workflows/fix.md");
  expect(prompt).toContain("User requested: use node 25");
});
