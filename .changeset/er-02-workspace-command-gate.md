---
"@syncrona/mcp-server": patch
---

`run_workspace_command` now treats interpreters, foreign package runners, path-qualified binaries and `syncrona fluent run` as host code execution: they are refused unless the operator enables `allowFullNodeAccess`, and then still need `confirmDestructive=true`. Read-only `cat`, `ls` and `git` operands must stay inside the workspace (symlinks followed) and must not name a secret file such as `.env`, `.npmrc` or anything under `.ssh`; a violation is gated the same way. `git ls-remote` is no longer run unconfirmed.
