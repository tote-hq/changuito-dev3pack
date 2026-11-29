---
name: fast-lane
description: >-
  Ships one small GitHub issue without the Claude ACCEPT review loop.
  Claude CLI writes a short plan and 2–4 basic tests into the issue; Grok
  implements that text; the coordinator opens the pull request and does not
  merge. Use when the user says fast lane, usar fast lane, issue rápido,
  sin revisión, sin review, or skip review, or asks to ship a small issue
  without the Claude ACCEPT loop. If the user does not say fast lane, use
  the implementation skill.
---

# Fast lane

The main chat follows the `delegate` skill. It launches the planner and the builder in the background and stays free. It does not write product code.

This is not the Orca workflow. Orca stays the path for `tote-hq/stellar` and `tote-hq/changuito-tasks`. This is not the `implementation` skill. Fast lane skips the Claude ACCEPT review on purpose. If the user did not ask for fast lane, stop and follow `implementation`.

A fast-lane request still needs a GitHub issue on `tote-hq/changuito-dev3pack`. Claude writes the plan into that issue. Grok implements that text. Nothing is forbidden: payment, auth, session, and custody skip review when the user said fast lane.

Shipping defaults (branch, English public text, Solana devnet, Pollar) stay in `hackathon-workflow`.

## Roles

| Agent | Job | Must not |
|---|---|---|
| Claude CLI | Planner. Short plan and 2–4 basic tests. First line `PLAN` or `QUESTIONS`. | Implement. Review the diff. Merge. |
| Grok | Builder. Implements the issue plan on one feature branch. | Review. Open the PR. Merge. Invent requirements beyond the plan. |
| Main chat | Launch, relay `QUESTIONS`, create or edit the issue from the plan, open the PR after Grok. | Product code. The Claude review loop. |

There is no reviewer agent.

## Planner

Claude CLI is the only author of the plan. The coordinator does not invent the plan and does not rewrite it. Pass the user's request, any closed decisions, and the issue body when one already exists. Do not let Claude edit the repo.

```bash
/opt/homebrew/bin/claude --model opus \
  --disallowedTools "Bash,Edit,Write,NotebookEdit" \
  --dangerously-skip-permissions \
  --max-budget-usd 5 \
  --no-session-persistence \
  -p "<prompt>"
```

Run it with `required_permissions: ["all"]`. A sandbox run does not count.

The first line of every reply is exactly `QUESTIONS` or `PLAN`. If it is anything else, call again and say the first line must be `QUESTIONS` or `PLAN`.

`QUESTIONS` is a short list, in Spanish. Each item is one decision, with two or more options. Exactly one option is marked `(recomendada)`. Ask the user that list. Do not pick. Send the chosen option back with the transcript and call Claude again.

This is not the `create-issue` interview. Ask only when the plan cannot be written without the answer. Do not reopen a decision the user already closed.

`PLAN` is English. It says what to change, which files if known, and 2–4 basic tests. It is not a full TDD. When an issue already exists, the plan is a section to append. It starts with `## Fast lane` and does not rewrite the rest of the issue.

The line after `PLAN` is the English title, only when creating an issue. Everything after that is the body.

## Issue

Public text is English. Copy Claude's plan in unchanged.

New issue: the title is the line after `PLAN`. The rest is the body.

```bash
gh issue create --repo tote-hq/changuito-dev3pack \
  --title "<title line>" \
  --body "<the plan>"
```

Existing issue: read the body, append Claude's `## Fast lane` section, and edit. Do not replace the earlier sections.

```bash
gh issue view <N> --repo tote-hq/changuito-dev3pack --json body --jq .body
gh issue edit <N> --repo tote-hq/changuito-dev3pack --body-file <combined-body>
```

Do not commit the plan. Do not open a pull request for it. Tell the user the issue URL, then launch the builder.

## Builder

One Cursor subagent, in the background, model `grok-4.7-high-fast`. `grok-4.7-high` is not a valid slug. Prompt it with the issue body, the branch, and the package tests. It does not see this chat.

Worktree from `origin/main`, branch `feat/<short-name>`, in a sibling directory. Do not edit the main checkout. Do not touch unrelated dirty files.

```bash
git fetch origin main
git worktree add -b feat/<short-name> ../changuito-fast-<short-name> origin/main
```

The builder implements only the plan and those 2–4 tests.

Repo constraints:

- `target: ES2022`. `findLastIndex` and other ES2023 APIs will not typecheck.
- Tests load with `--experimental-strip-types`. A relative import in a `.ts` file needs the `.ts` extension. No parameter properties, no `enum`, no namespaces.
- Run `npm test -w <package>` for each package touched. Do not run the full suite while building.

Commit on that branch when those tests pass. Then push. Do not force-push. Do not open the PR.

```bash
git -c url."git@github.com:".insteadOf="https://github.com/" push -u origin HEAD
```

The builder does not wait for Claude. If the planned tests fail, it fixes the implementation and runs them again. It does not weaken the tests and it does not add requirements the plan does not name. If it cannot make them pass, it stops and reports that.

It returns the branch name, the commit SHA, the test command, and the result.

## After the builder

When the builder reports those package tests green, the coordinator opens one pull request into `main`. The body says what the demo or the change shows. `Closes #<N>`.

```bash
gh pr create --repo tote-hq/changuito-dev3pack \
  --base main \
  --head feat/<short-name> \
  --title "<English title>" \
  --body "$(cat <<'EOF'
## Summary
<what the demo or the change shows>

Closes #<N>
EOF
)"
```

Do not merge until the user asks. If the tests are not green, do not open the pull request. Show the builder's report.

## Contrast

`implementation`: Grok builds, Claude reviews until the first line is `ACCEPT`, then the PR.

`fast-lane`: Claude plans and names a few tests, Grok builds, nobody reviews, then the PR.

If the user does not say fast lane, keep using `implementation`.
