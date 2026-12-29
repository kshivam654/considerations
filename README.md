# considerations

A Claude Code plugin that keeps the reasoning behind a change next to the change.

While Claude works, it notes the choices the diff can't explain: why this approach, what it rejected, what it assumed, what could go wrong, what it never checked. Those notes go into the commit message as a `Considerations:` block. When a pull or merge request is opened, the blocks from all its commits are collected into the description. The reviewer, or the reviewer's Claude, starts from the author's reasoning instead of guessing at it.

```
Fix duplicate invoices on retry

Retry now reuses the idempotency key from the first attempt.

Considerations:
- Why: the key is stored on the job row, so a worker restart reuses it.
- Rejected: a unique DB index; it would fail old duplicate rows on migration.
- Risk: jobs created before this deploy have no key and can still double-send.
- Unchecked: the Stripe sandbox; tested against the mock only.
```

The PR description then gets:

> ## Considerations
>
> **3f2a9c1** Fix duplicate invoices on retry
> - Why: the key is stored on the job row, so a worker restart reuses it.
> - Rejected: a unique DB index; it would fail old duplicate rows on migration.
> - ...

Plain git, nothing hidden: the notes live in the commit history, survive rebases and forks, and work with any host.

## Install

```
/plugin marketplace add kshivam654/considerations
/plugin install considerations@considerations
```

Restart Claude Code. Requires Node 18+ and git.

## How it works

| Piece | When | What it does |
|---|---|---|
| `hooks/inject.js` | Session start, and every subagent start | Gives the model the rules in `skills/considerations/SKILL.md`. Subagents don't see session context, so they get their own copy. |
| `hooks/guard.js` | Before every Bash call | Denies `git commit -m ...` whose message has no `Considerations:` block, and `gh pr create` / `glab mr create` whose body lacks the collected section. The deny reason contains the ready-made section, so Claude pastes it and retries. |
| `skills/considerations-review` | "review this PR", `/considerations:considerations-review 42` | Reads the section (or the commits), checks every claim against the code, and reports which hold, which are wrong, which are open, and what the author didn't explain. |
| `action.yml` | Every push to a GitHub PR | Rebuilds the section in the PR description from the PR's commits, so PRs opened in the web UI or by people without the plugin get it too. |
| `bin/considerations.js` | Anywhere | `collect [base]` prints the section for `base..HEAD`; `pr-body <file>` upserts it into a description. |

Labels used in the block: `Why`, `Rejected`, `Assumed`, `Risk`, `Unchecked`, `Intuition`, `Review`. Trivial commits write `Considerations: none`.

## GitHub Action

Keep PR descriptions in sync on every push:

```yaml
# .github/workflows/considerations.yml
name: considerations
on:
  pull_request:
    types: [opened, synchronize, reopened]
permissions:
  pull-requests: write
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: kshivam654/considerations@v0.1.0
```

It reads commit messages through the API and never checks out or runs PR code. The section sits between `<!-- considerations:start -->` and `<!-- considerations:end -->`, and the rest of the description is left alone. Pull requests from forks get a read-only token, so the description isn't updated there. Running `considerations collect` locally still works for them.

GitLab: run `node bin/considerations.js collect origin/$CI_MERGE_REQUEST_TARGET_BRANCH_NAME` in a merge request pipeline and post it with `glab mr update`. A ready-made GitLab template isn't included yet.

## Settings

- `CONSIDERATIONS=off` in the environment disables both the rules and the guard.

## Limits

- The guard checks only inline messages (`-m`, heredocs). `git commit -F file`, the editor, `--fill` and `--body-file` pass unchecked. Claude normally uses `-m`.
- The Action sees at most 250 commits per PR (a GitHub API limit).
- Commits you write by hand get no block unless you write one. The plugin guides Claude, not your editor.

## Development

```
node --test test/
claude --plugin-dir .    # try it locally
```

Design borrowed from [ponytail](https://github.com/DietrichGebert/ponytail): one skill file is both the on-demand skill and the always-on rules, injected at session and subagent start, with hooks that fail open.

## License

MIT
