import { readFile } from "node:fs/promises";

export type WorkflowInfo = {
  file: string;
  name: string;
  description?: string;
};

export async function readWorkflowInfo(file: string, cwd = process.cwd()): Promise<WorkflowInfo> {
  const text = await readFile(`${cwd}/${file}`, "utf8");
  const frontmatter = parseFrontmatter(text);
  return {
    file,
    name: frontmatter.name ?? file,
    description: frontmatter.description,
  };
}

function parseFrontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return {};
  const data: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const item = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!item) continue;
    data[item[1]!] = unquote(item[2]!.trim());
  }
  return data;
}

function unquote(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
