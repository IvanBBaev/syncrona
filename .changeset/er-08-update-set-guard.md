---
"syncrona": minor
"@syncrona/types": minor
---

`syncrona push` now reads the update set the session captures into for the application before it writes and refuses the run when it is the application's Default set or none is selected, a set of another application, or a set that is not in progress. `--allow-default-update-set` lifts only the Default refusal. **Behaviour change:** a push that used to land silently in the Default update set now fails unless that flag is given. `push --update-set <name>` creates the set in the application, selects it for both the session and the application, and stops before writing if another session changed the selection. After the push the set is re-read, and a change during the run exits non-zero. `--dry-run` previews the decision; watch mode and `deploy` do not run the check. `PushCmdArgs` gains `allowDefaultUpdateSet` (ER-08).
