---
"@syncrona/mcp-server": patch
---

Tool results are now protected at a single choke point before they reach the model. Every successful result is wrapped in the untrusted-data fence unless the tool is on a short list of server-composed outputs. Credential-shaped strings, credential-named columns (including dot-walks such as `basic_auth_profile.password`) and the values of password-typed records are replaced by redaction markers, in error results too. `sn_query_records` and `sn_get_record_history` refuse credential tables (`oauth_entity`, `sys_auth_profile_basic`, `oauth_credential`, every `*_credentials` table) unless the operator starts the server with `SYNCRONA_MCP_ALLOW_CREDENTIAL_READS=1`.
