# Validation interviews (BA1)

> The single highest-leverage missing thing: **evidence anyone wants this enough
> to switch.** The roadmap is currently self-derived. Run 5 interviews and one
> brownfield pilot before investing more build or marketing. This is a script you (the owner) run — it
> cannot be implemented in code.

## Goal

Test four hypotheses, in order of importance:
1. **Problem is real & painful** — Studio/manual change movement genuinely hurts.
2. **Current alternative is weak** — what they use today and why it frustrates.
3. **Willingness to switch** — would they adopt a CLI/local-first workflow.
4. **Must-have gates** — auth (OAuth/SSO), support, compatibility — dealbreakers.

(Bonus: willingness to pay, for the business-model decision in BA5.)

## Who to recruit (5)

- **2–3 ServiceNow SIs / consultancies** (the beachhead — P3).
- **2–3 internal platform devs/leads** who maintain existing scoped apps (P1/P2).
- Reach via the ServiceNow Developer Community, LinkedIn, r/servicenow.

## Rules

- **Discovery, not pitch.** Ask about their world; do **not** demo until the end.
- Ask about **past behavior**, not hypotheticals ("walk me through the last time
  you moved a change" beats "would you use X?").
- Shut up and listen. Record (with consent) or take verbatim notes.
- ~30 minutes.

## Consent

Explain the research purpose and who can read the notes. Ask permission to
take anonymized notes and separately ask before recording. Respect refusals
and deletion requests. Avoid instance identifiers, customer code, personal
data and credentials. Agree on retention before starting.

## Script

**Warm-up**
1. Tell me about your team and how many scoped apps you work on.

**Problem discovery (hypothesis 1)**
2. Walk me through the last time you edited and moved a scoped-app change from
   dev to a higher environment. What did each step look like?
3. Which steps worked well? What, if anything, took longer than expected?
4. How was the last change reviewed and versioned?
5. Which tools did you use and why?
6. Tell me about the last time the team evaluated a different workflow.
7. What authentication and storage policies applied?
8. Who decided whether the team could adopt it?
9. How do you handle changes made by others during a deployment?
10. Where, if anywhere, did AI tools participate? What information could they access?
11. How did the team evaluate cost, support and purchasing?
12. What next step, if any, would be useful to you?

## Private interview log

Keep a separate copy outside the repository. Record unknowns explicitly.

| Session code | Consent and deletion date | Role | Last change and tools | Unprompted pain | Required controls | Pilot decision | Evidence against assumptions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

## Decision gate

- **At least 3 of 5 describe the pain unprompted AND would pilot** → proceed to
  soft launch (`docs/GO_TO_MARKET.md`).
- **Mixed/weak** → the problem may not be acute enough; reconsider scope or
  audience before more build/marketing.
- **SSO is unanimous** → it moves back onto the roadmap regardless of other
  signals (the auth-code grant is currently not planned).

## Brownfield pilot (1)

Pick an interviewee with a real, existing scoped app and a sub-production
instance. Start on read-only steps; the pilot partner runs every write.

1. Run `syncrona init` and select the existing scope. Confirm the downloaded files.
2. Commit the result to their Git and run `syncrona status`.
3. Make one small change and run `syncrona push --dry-run`, then `syncrona push`.
4. Change the same record on the instance and confirm the next push is refused.
5. Ask them to file the outcome with the *Brownfield success story* issue
   template, or send it privately.

**The pilot succeeds** when the first safe push lands within one working session,
without maintainer help beyond the docs, and the partner would use it again. Log
the time to first push and every point where they got stuck.
