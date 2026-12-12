---
description: Run the local checks, then /code-review and /security-review, before a PR is marked ready
---

Get this branch ready for the maintainer's review. Follow CLAUDE.md.

1. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and
   `npm run build-storybook`. Fix anything that fails before going on.
2. Check that the change has tests that would fail without it, and that any
   component whose look or states changed has an up-to-date story.
3. Run `/code-review` on this branch's diff against `main`. Fix each real
   finding; note any you disagree with and why.
4. Run `/security-review` on the same diff, and also check it against the
   "Faucet security checklist" in CLAUDE.md (secrets, server-side checks,
   atomic claim limits, the privacy promise, hot wallet, RPC errors, D1
   migrations).
5. If the UI changed, remind the contributor that the PR needs before and
   after screenshots in dark and light mode.
6. Print a short summary for the PR's "Agent review" section: what each review
   found and what was done about it. Do not merge or push to `main`.
