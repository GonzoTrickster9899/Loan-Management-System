---
description: Verify a finished phase against its prompt and the Definition of Done, run every check, and update the roadmap status
argument-hint: "<phase prompt name, for example fix-security>"
---
# Verify phase: ${1:-the phase marked In progress in .pi/ROADMAP.md}

This is a review and reporting task. Do not change application code. The only exceptions are
trivial documentation fixes, such as a missing README table row or a typo, and you must list each
one. Report everything else as a finding.

## Steps

1. **Identify the phase.** Open `.pi/prompts/<phase>.md` and `.pi/ROADMAP.md`. List the phase's
   requirements and its "When you finish" items.
2. **Look at what changed.** Run `git status` and `git diff --stat` against the branch the work
   started from. Ask the user if that branch is unclear. Group the changes by area: server, client,
   scripts, docs.
3. **Run the checks** and record each exact command with its result (pass or fail counts, and the
   first error):
   - `npm run lint`
   - `npm test`
   - `npm run build`
   - `npm run check:emoji`, if it exists
   - `npm run test:e2e`, if it is configured and the services are running

   A check that could not run is reported as not run, with the reason, never as passed.
4. **Check the requirements.** Mark each requirement in the phase prompt as Met, Partially met, or
   Not met, with evidence: a file and line, or a test name.
5. **Security review.** For each changed server route, go through the `secure-endpoint` checklist
   and list any gaps.
6. **Money review.** For each changed file that handles money, check the `loan-math` rules:
   centavos, rounding, residuals, rate periods, and timezone.
7. **UX review.** Changed UI text is plain and has no emoji. No control or indicator does nothing.
   Errors say what the user can do next.
8. **Docs.** The README (endpoints, env vars, setup), `.env.example`, and AGENTS.md (if the
   commands changed) match the code.
9. **Leftovers.** Search the changed files for `TODO`, `FIXME`, `console.log`, `debugger`,
   `.only(`, `.skip(` (skips are allowed only when named with a SEC or BUG id that a later phase
   owns), hardcoded secrets, and leftover test data.

## Output

1. A table: requirement, status, evidence.
2. The check results, with the exact commands.
3. A verdict: Ready, Ready with follow-ups, or Not ready.
4. The follow-ups, each one specific and small.
5. A suggested commit message: an imperative subject line, the SEC or BUG ids in the body, no emoji.
   Do not commit unless the user asks.

Then update the phase's row in `.pi/ROADMAP.md`:

- Ready, or Ready with follow-ups: Done, with today's date and the branch name.
- Not ready: In progress, with the blockers.
