---
name: write-test
summary: Test whether Codex exec under Cotion can modify files without TTY confirmation.
---

# Workflow

Create or overwrite `tmp/cotion-write-test.txt` with exactly:

```
cotion write test ok
```

Then append Cotion run log events using the current protocol:

- an artifact named `changed-file` whose `path` is `tmp/cotion-write-test.txt`
- a result saying the file was written successfully
- a final success status
