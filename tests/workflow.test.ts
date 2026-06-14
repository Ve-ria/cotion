import { mkdir, writeFile, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { readWorkflowInfo } from "../src/workflow.js";

describe("readWorkflowInfo", () => {
  it("reads name and description from frontmatter", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-workflow-"));
    await mkdir(join(cwd, ".cotion", "workflows"), { recursive: true });
    await writeFile(join(cwd, ".cotion", "workflows", "fix.md"), `---
name: fix bugs
description: Fix issues requested by the user.
---

# Workflow
`);

    await expect(readWorkflowInfo(".cotion/workflows/fix.md", cwd)).resolves.toEqual({
      file: ".cotion/workflows/fix.md",
      name: "fix bugs",
      description: "Fix issues requested by the user.",
    });
  });

  it("falls back to file when frontmatter has no name", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-workflow-"));
    await mkdir(join(cwd, ".cotion", "workflows"), { recursive: true });
    await writeFile(join(cwd, ".cotion", "workflows", "plain.md"), "# Workflow\n");

    await expect(readWorkflowInfo(".cotion/workflows/plain.md", cwd)).resolves.toEqual({
      file: ".cotion/workflows/plain.md",
      name: ".cotion/workflows/plain.md",
      description: undefined,
    });
  });
});
