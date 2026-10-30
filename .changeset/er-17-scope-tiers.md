---
"syncrona": minor
"@syncrona/fluent": patch
---

Every CLI command now belongs to a scope tier — Core, Supported or Experimental — recorded in the command registry and documented in `docs/VERSIONING.md` ("Scope tiers"). Experimental surfaces sit outside the stability promise and are feature-frozen for v1.3 and v1.4: `mirror` is marked `[experimental]` in `--help` and prints a one-line notice on every run (to stderr under `--json`), as does `fluent --engine native`, and the automatic fallback to the native Fluent engine names the tier in its notice. `check-env` on native Windows now reports it as Experimental (best effort), with WSL2 as the supported Windows setup (ER-17).
