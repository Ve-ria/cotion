import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const templateDir = join(dirname(fileURLToPath(import.meta.url)), "templates");

export const cotionTs = readTemplate("cotion.ts");
export const cotionMd = readTemplate("cotion.md");

export const exampleWorkflow = `---
name: fix
description: Fix issues requested by the user and report the result.
---

# Workflow

Fix the requested issue if enough context is available.

If you cannot safely fix it, do not guess. Write an error status with concrete suggestions.
`;

function readTemplate(name: string): string {
  return readFileSync(join(templateDir, name), "utf8");
}
