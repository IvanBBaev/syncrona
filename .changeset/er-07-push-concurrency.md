---
"syncrona": minor
"@syncrona/types": minor
---

`syncrona push` and watch mode now read every record back before writing it and refuse a record that was saved on the instance after the last pull (its `sys_mod_count` no longer matches the baseline `download` / `refresh` stored in the manifest) or that no longer belongs to the application scope. `push --force` overwrites the instance's change; the scope check always runs. The manifest records `baselineInstance`, and `MetaRecord` carries `sys_mod_count` / `sys_updated_on`.
