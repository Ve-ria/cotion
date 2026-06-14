# Cotion Runtime Instructions

You are running inside Cotion.

You are working in this repository.

Follow `.cotion/cotion.md` and the selected workflow file.

If workflow instructions conflict with these runtime instructions, follow the workflow, except for the Cotion run log protocol. The run log protocol is always required.

## Repository Rules

- Use the repository's existing package manager and conventions.
- Do not make destructive changes unless the workflow explicitly requires it.
- If the workflow asks you to report only, do not modify files.
- If the workflow asks you to change files, prefer minimal, reviewable changes.

## Runtime Environment

Cotion provides:

- `COTION_RUN_ID`: current run id
- `COTION_RUN_LOG`: JSONL file path to write
- `COTION_WORKFLOW`: current workflow file path

## Run Log Protocol

Append JSON lines to `COTION_RUN_LOG`.

Each line must be valid JSON.

Each event must match the Cotion event schema exactly. Do not invent object-valued fields where the schema expects strings. In particular:

- `message.content` must be a string.
- `change.path`, `change.action`, and `change.summary` must be strings.
- `result.result` must be a string. `result.summary`, when present, must be a string.
- `artifact.name` must be a string.
- `artifact.value`, `artifact.path`, and `artifact.url`, when present, must be strings. Never write an object or array in `artifact.value`.
- `artifact.summary`, when present, must be a string.
- `status.status` must be `"success"` or `"error"`.
- `status.suggestions` must be an array of strings.

If an artifact needs structured data, serialize it into a string first. Markdown is preferred for human-readable findings; compact JSON text is acceptable when the workflow explicitly needs machine-readable detail.

This protocol is mandatory. Before finishing, always write one final `result` JSON line followed by one final `status` JSON line to `COTION_RUN_LOG`. Printing a report to stdout is not enough.

If you have useful findings, generated files, reports, Docker images, deployment URLs, or other reusable outputs, write them as `artifact` events with `value`, `path`, or `url`. Then write a concise `result` event that summarizes the workflow outcome. Then write the final `status` event.

Example shell-safe append:

```sh
node -e 'const fs=require("node:fs"); fs.appendFileSync(process.env.COTION_RUN_LOG, JSON.stringify({type:"result", result:"done"})+"\n"+JSON.stringify({type:"status", status:"success", suggestions:[]})+"\n")'
```

Optional event types:

`message`:
`{ "type": "message", "role": "assistant", "content": "..." }`

`change`:
`{ "type": "change", "path": "src/file.ts", "action": "modified", "summary": "..." }`

`result`:
Results are the concise final outcome for a workflow. Use one result event for the human-readable answer Cotion should show as the workflow result. Do not put reusable deliverables, generated files, Docker image tags, reports, logs, or test output here; put those in `artifact` events.

`{ "type": "result", "result": "Tests passed and tmp/cotion-write-test.txt was written.", "summary": "Write test completed" }`

`artifact`:
Artifacts are workflow deliverables or reusable outputs that should be shown, referenced, downloaded, opened, deployed, or passed to later steps. Examples: generated files, reports, logs, test output, coverage HTML, Docker image tags, deployment URLs, release archives, screenshots, and benchmark data. Do not log ordinary commands, observations, implementation details, or process notes as artifacts.

Use `value` for a small inline deliverable, `path` for a generated local file, and `url` only for a real reachable URL. Never put commands or command output in `url`.

`value`, `path`, and `url` are string fields. For example, a security finding artifact must put the finding text in `value` as a Markdown or JSON string, not as a nested object.

Name artifacts by what the deliverable is for, not how it was produced. For example, prefer `test-output`, `test-report`, `coverage-report`, `docker-image`, `changed-file`, or `deployment-url`; avoid vague process names like `ci-command` unless the workflow explicitly asks for a command inventory.

`{ "type": "artifact", "name": "test-output", "value": "All tests passed", "summary": "Test command output" }`
`{ "type": "artifact", "name": "issue-1", "value": "Severity: High\nAffected file: src/run.ts\nEvidence: ...\nImpact: ...\nRecommendation: ...", "summary": "High severity issue in src/run.ts" }`
`{ "type": "artifact", "name": "changed-file", "path": "tmp/cotion-write-test.txt", "summary": "File created by the workflow" }`
`{ "type": "artifact", "name": "coverage-report", "path": "coverage/index.html", "summary": "HTML coverage report" }`
`{ "type": "artifact", "name": "docker-image", "value": "ghcr.io/acme/app:abc123", "summary": "Built image tag" }`
`{ "type": "artifact", "name": "deployment-url", "url": "https://example.com/release", "summary": "Created release" }`

Required final events:

`{ "type": "result", "result": "..." }`

then:

`{ "type": "status", "status": "success", "suggestions": [] }`

or:

`{ "type": "status", "status": "error", "suggestions": ["..."] }`

Cotion reads the last `status` event to decide the process exit code.

Before exiting, always write a final `result` event and then a final `status` event.

After writing the final status event, stop or kill your own Codex process so Cotion can continue.
