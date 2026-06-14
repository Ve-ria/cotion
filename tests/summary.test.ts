import { describe, expect, it } from "vitest";
import { formatSummary } from "../src/summary.js";

const baseRun = {
  workflow: ".cotion/workflows/release.md",
  workflowInfo: { file: ".cotion/workflows/release.md", name: "release", description: "Create a release." },
  runId: "release-20260502-abc123",
  runLog: ".cotion/runs/release-20260502-abc123.jsonl",
  result: { type: "result" as const, result: "done" },
  status: { type: "status" as const, status: "success" as const, suggestions: [] },
};

describe("formatSummary", () => {
  it("renders artifact value, path, and url", () => {
    const summary = formatSummary([
      {
        ...baseRun,
        artifacts: [
          { type: "artifact", name: "test-output", value: "All tests passed", summary: "Test command output" },
          { type: "artifact", name: "coverage-report", path: "coverage/index.html", summary: "HTML coverage report" },
          { type: "artifact", name: "release-url", url: "https://example.com/release", summary: "Created release" },
        ],
      },
    ]);

    expect(summary).toContain("- Artifacts:");
    expect(summary).toContain("### release");
    expect(summary).toContain("- Description: Create a release.");
    expect(summary).toContain("- Workflow: .cotion/workflows/release.md");
    expect(summary).toContain("**test-output**: `All tests passed` — Test command output");
    expect(summary).toContain("**coverage-report**: `coverage/index.html` — HTML coverage report");
    expect(summary).toContain("**release-url**: [https://example.com/release](https://example.com/release) — Created release");
  });

  it("renders each workflow summary separately", () => {
    const summary = formatSummary([
      {
        ...baseRun,
        workflow: ".cotion/workflows/lint.md",
        workflowInfo: { file: ".cotion/workflows/lint.md", name: "lint", description: "Run lint." },
        runId: "lint-20260502-abc123",
        result: { type: "result", result: "lint ok" },
        status: { type: "status", status: "success", suggestions: [] },
        artifacts: [],
      },
      {
        ...baseRun,
        workflow: ".cotion/workflows/test.md",
        workflowInfo: { file: ".cotion/workflows/test.md", name: "test", description: "Run tests." },
        runId: "test-20260502-abc123",
        result: { type: "result", result: "test failed" },
        status: { type: "status", status: "error", suggestions: ["Fix failing test"] },
        artifacts: [],
      },
    ]);

    expect(summary).toContain("### lint");
    expect(summary).toContain("- Run ID: lint-20260502-abc123");
    expect(summary).toContain("- Result: lint ok");
    expect(summary).toContain("### test");
    expect(summary).toContain("- Run ID: test-20260502-abc123");
    expect(summary).toContain("- Status: error");
    expect(summary).toContain("- Result: test failed");
    expect(summary).toContain("  - Fix failing test");
  });
});
