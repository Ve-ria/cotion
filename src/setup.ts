import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cotionMd, cotionTs, exampleWorkflow } from "./templates.js";

export async function setup(project = "newproject", cwd = process.cwd()): Promise<void> {
  const dir = join(cwd, ".cotion");
  await mkdir(join(dir, "workflows"), { recursive: true });
  await mkdir(join(dir, "runs"), { recursive: true });
  await writeFile(join(dir, "cotion.md"), cotionMd, { flag: "wx" }).catch(ignoreExists);
  await writeFile(join(dir, "cotion.ts"), cotionTs, { flag: "wx" }).catch(ignoreExists);
  await writeFile(join(dir, "workflows", "fix.md"), exampleWorkflow, { flag: "wx" }).catch(ignoreExists);
  console.log(`Created Cotion project: ${project}`);
}

function ignoreExists(error: any) {
  if (error?.code !== "EEXIST") throw error;
}
