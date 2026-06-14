---
name: security
summary: Inspect the repository for security issues and report findings without changing files.
---

# Workflow

You are reviewing this repository for security issues.

This is a report-only workflow. Do not modify files, run formatters that write files, apply patches, update lockfiles, install packages, or otherwise create persistent changes in the repository.

Tasks:
- Inspect source, tests, configuration, package metadata, and generated CLI behavior where relevant.
- Look for command injection, unsafe file access/path traversal, secrets leakage, insecure defaults, broken validation, dependency/script risks, and anything that could surprise users.
- Prefer evidence-backed findings over speculation.
- If you need verification, use read-only commands where possible. Do not create or modify test files.
- Report findings clearly. If there are no findings, report that no issues were found and summarize the areas checked.

Deliverables:
- Write each security finding as its own `artifact` event named `issue-1`, `issue-2`, and so on.
- Each issue artifact should include the affected file or area, severity, evidence, impact, and a concrete remediation recommendation.
- Use `value` for issue artifacts unless a generated external report file already exists. `value` must be a string, so write findings as Markdown or serialized JSON text rather than nested JSON objects.
- Write a concise `result` event summarizing the number and severity of findings.
- Finish with a `status` event. Use `success` when the report was completed, even if findings were found. Use `error` only when the review could not be completed.
