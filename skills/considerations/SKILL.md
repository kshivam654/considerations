---
name: considerations
description: >
  Record the intuitions and considerations behind a change in its commit message
  (decisions, rejected options, risks, what was not checked) and carry them into
  the PR/MR description so reviewers see the reasoning. Use when committing,
  opening a pull or merge request, or when the user says "considerations".
---

# Considerations

The diff shows what changed. Reviewers also need the reasoning behind it, which is lost when the session ends. Record it in the commit.

## While you work

Keep a mental note of choices that are not obvious from the diff: why this approach, what you tried or rejected, assumptions you made, edge cases you chose to ignore, things you could not check.

## Every commit message

Write a `Considerations:` block after the body, before any trailers. One bullet per point, each starting with `- ` and a label:

```
Fix duplicate invoices on retry

Retry now reuses the idempotency key from the first attempt.

Considerations:
- Why: the key is stored on the job row, so a worker restart reuses it.
- Rejected: a unique DB index; it would fail old duplicate rows on migration.
- Risk: jobs created before this deploy have no key and can still double-send.
- Unchecked: the Stripe sandbox; tested against the mock only.

Co-Authored-By: ...
```

Labels: `Why`, `Rejected`, `Assumed`, `Risk`, `Unchecked`, `Intuition` (a hunch you did not verify), `Review` (where a reviewer should look hard). Use only the ones that apply. Write plain, specific sentences with file or function names; no filler. For a trivial commit (typo, formatting, version bump) write `Considerations: none`.

## Opening a PR or MR

Put the collected section in the description. Generate it with:

```
node "${CLAUDE_PLUGIN_ROOT}/bin/considerations.js" collect <base-branch>
```

Paste its output unchanged, markers included, at the end of the PR/MR body. The plugin blocks a commit or PR without it and tells you what is missing.
