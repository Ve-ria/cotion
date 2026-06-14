import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { readFinalStatus, readRunLog } from "../src/runlog.js";

it("reads last status event", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cotion-"));
  const file = join(dir, "run.jsonl");
  await writeFile(file, [
    JSON.stringify({ type: "status", status: "error", result: "old" }),
    JSON.stringify({ type: "message", content: "hello" }),
    JSON.stringify({ type: "status", status: "success", result: "done", suggestions: [] }),
  ].join("\n"));
  await expect(readFinalStatus(file)).resolves.toMatchObject({ status: "success" });
});

it("reads result separately from status", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cotion-"));
  const file = join(dir, "run.jsonl");
  await writeFile(file, [
    JSON.stringify({ type: "result", result: "wrote file", summary: "Write completed" }),
    JSON.stringify({ type: "status", status: "success", suggestions: [] }),
  ].join("\n"));

  await expect(readRunLog(file)).resolves.toMatchObject({
    status: { status: "success" },
    result: { result: "wrote file", summary: "Write completed" },
  });
});

it("returns error when status is missing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cotion-"));
  const file = join(dir, "run.jsonl");
  await writeFile(file, JSON.stringify({ type: "message", content: "hello" }));
  await expect(readFinalStatus(file)).resolves.toMatchObject({ status: "error" });
});

it("reads artifact value, path, and url events", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cotion-"));
  const file = join(dir, "run.jsonl");
  await writeFile(file, [
    JSON.stringify({ type: "artifact", name: "test-output", value: "All tests passed" }),
    JSON.stringify({ type: "artifact", name: "coverage-report", path: "coverage/index.html" }),
    JSON.stringify({ type: "artifact", name: "release-url", url: "https://example.com/release" }),
    JSON.stringify({ type: "result", result: "done" }),
    JSON.stringify({ type: "status", status: "success", suggestions: [] }),
  ].join("\n"));

  await expect(readRunLog(file)).resolves.toMatchObject({
    status: { status: "success" },
    artifacts: [
      { name: "test-output", value: "All tests passed" },
      { name: "coverage-report", path: "coverage/index.html" },
      { name: "release-url", url: "https://example.com/release" },
    ],
  });
});
