import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("loads .cotion/cotion.ts", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-config-"));
    await mkdir(join(cwd, ".cotion"));
    await writeFile(join(cwd, ".cotion", "cotion.ts"), `
      import { config } from "@syd3ac/cotion";

      export default config({
        adapter: {
          provider: "codex",
          api: {
            baseUrl: "https://example.test/v1",
            key: "test-key",
          },
          model: "test-model",
        },
      });
    `);

    await expect(loadConfig(cwd)).resolves.toMatchObject({
      adapter: {
        provider: "codex",
        api: {
          baseUrl: "https://example.test/v1",
          key: "test-key",
        },
        model: "test-model",
      },
    });
  });

  it("rejects unsupported providers", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-config-"));
    await mkdir(join(cwd, ".cotion"));
    await writeFile(join(cwd, ".cotion", "cotion.ts"), `
      import { config } from "@syd3ac/cotion";
      export default config({ adapter: { provider: "other" } });
    `);

    await expect(loadConfig(cwd)).rejects.toThrow("Unsupported adapter provider: other");
  });

  it("supports gemini provider config", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-config-"));
    await mkdir(join(cwd, ".cotion"));
    await writeFile(join(cwd, ".cotion", "cotion.ts"), `
      import { config } from "@syd3ac/cotion";
      export default config({
        adapter: {
          provider: "gemini",
          bin: "gemini",
          api: {
            baseUrl: "https://gemini-proxy.test",
            key: "gemini-key",
          },
          model: "gemini-2.5-flash",
        },
      });
    `);

    await expect(loadConfig(cwd)).resolves.toMatchObject({
      adapter: {
        provider: "gemini",
        bin: "gemini",
        api: {
          baseUrl: "https://gemini-proxy.test",
          key: "gemini-key",
        },
        model: "gemini-2.5-flash",
      },
    });
  });

  it("supports legacy unscoped config imports", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "cotion-config-"));
    await mkdir(join(cwd, ".cotion"));
    await writeFile(join(cwd, ".cotion", "cotion.ts"), `
      import { config } from "cotion";
      export default config({ adapter: { provider: "codex" } });
    `);

    await expect(loadConfig(cwd)).resolves.toMatchObject({
      adapter: { provider: "codex" },
    });
  });
});
