---
"syncrona": patch
---

`--help`, `--version`, a bare `syncrona` and `syncrona completion` no longer read the OS credential store or run the update check, and no longer print the "No sync.config.js found" or flat-layout notices. A locked keychain can no longer make `--help` hang (ER-12).
