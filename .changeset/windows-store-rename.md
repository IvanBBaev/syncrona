---
"@syncrona/credential-store": patch
---

Retry a Windows sharing error during atomic credential or profile replacement up to four times. A persistent failure leaves the previous file in place and reports the error.
