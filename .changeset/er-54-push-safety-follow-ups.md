---
"syncrona": minor
---

Push-safety follow-ups. `push --prune` now runs after the conflict guard: the same read-back checks every record before any DELETE, a record saved on the instance since the pull is not deleted unless `--force`, and when the push refuses any record no record is deleted in that run. The collaboration lock is taken before planning (dry runs included), and record baselines are saved per tier, also on the failure path. `syncrona dev` checks the connection before watching; each batch of saves takes the collaboration lock (a held lock postpones the batch and retries) and runs push's update-set check, refusing the Default set unless `--allow-default-update-set`. **Behaviour change:** declining any confirmation prompt (push, deploy, download, `init`, the `repair --prune` deletion, `fluent install` / `move-to-app`) now exits with code 130 instead of 0, and the auth and MCP commands set the exit code instead of calling `process.exit` (ER-54).
