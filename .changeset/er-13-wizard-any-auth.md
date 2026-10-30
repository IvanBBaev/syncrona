---
"syncrona": patch
---

`syncrona init` now uses the active stored profile whatever its auth method (Basic, OAuth password / client credentials / JWT bearer, API key), writes only `SN_INSTANCE` to the project `.env`, and warns when an existing `.env` still sets credential variables that would override the stored profile. Commands now load the stored profile for the project's `SN_INSTANCE` before falling back to the active one.
