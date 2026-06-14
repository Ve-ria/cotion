import { readFile } from "node:fs/promises";
import { transform } from "esbuild";

export type CotionConfig = {
  adapter?: {
    provider?: "codex" | "gemini" | string;
    bin?: string;
    api?: {
      baseUrl?: string;
      key?: string;
    };
    model?: string;
  };
};

export function config(value: CotionConfig): CotionConfig {
  return value;
}

export async function loadConfig(cwd = process.cwd()): Promise<CotionConfig> {
  const configPath = `${cwd}/.cotion/cotion.ts`;
  const source = await readFile(configPath, "utf8");
  const js = await transform(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} as any };
  const exports = module.exports;
  const require = (id: string) => {
    if (id === "@syd3ac/cotion" || id === "cotion") return { config };
    throw new Error(`Unsupported import in .cotion/cotion.ts: ${id}`);
  };
  new Function("module", "exports", "require", js.code)(module, exports, require);
  return normalizeConfig(module.exports.default ?? module.exports.config ?? module.exports);
}

function normalizeConfig(value: unknown): CotionConfig {
  if (!value || typeof value !== "object") throw new Error(".cotion/cotion.ts must export a config object");
  const config = value as CotionConfig;
  if (config.adapter?.provider && !["codex", "gemini"].includes(config.adapter.provider)) {
    throw new Error(`Unsupported adapter provider: ${config.adapter.provider}`);
  }
  return config;
}
