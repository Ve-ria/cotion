import { execa } from "execa";

export async function install(provider: string): Promise<void> {
  const packages: Record<string, string> = {
    codex: "@openai/codex",
    gemini: "@google/gemini-cli",
  };
  const packageName = packages[provider];
  if (!packageName) throw new Error(`Provider "${provider}" is not supported yet. Currently supported: ${Object.keys(packages).join(", ")}.`);
  await execa("npm", ["install", "-g", packageName], { stdio: "inherit" });
}
