---
name: implementation
description: >-
  Implements one issue with two agents. Grok builds and Claude reviews until
  the first line of the review is ACCEPT, against the issue requirements and
  the TDD. Use when starting or continuing an issue, implementing a TDD, or
  when the user asks Grok to build and Claude to review. A requirement with
  no issue yet uses the create-issue skill first.
---

# Implementation

If the user said fast lane, stop and follow the `fast-lane` skill. Do not start the review loop.

The main chat follows the `delegate` skill. It launches the builder in the background and stays free. When the builder finishes, it launches the reviewer in the background. It does not write the product code and it does not wait on either agent.

This is not the Orca workflow. Orca stays the path for `tote-hq/stellar` and `tote-hq/changuito-tasks`.

## Roles

| Agent | Job | Must not |
|---|---|---|
| Grok | Builder. Implements the issue on one feature branch. | Review its own diff. Merge. Invent requirements. |
| Claude | Reviewer. Judges the diff against the issue and the TDD. | Edit, write, or run the build. |

Shipping defaults (branch, English public text, Solana devnet, Pollar) stay in `hackathon-workflow`.

## Before the first launch

1. Read the issue. The body is the TDD, and its `UI` section is the UI spec when it has one. If there is no issue yet, stop and follow the `create-issue` skill. Do not let the builder guess the contract.
2. Branch from `main`: `feat/<short-name>`. One issue, one branch.
3. Give both agents the issue body. The reviewer never sees only a diff.

## Launch

Launch both on every issue. Do not skip the reviewer because the diff looks small.

**Builder.** A Cursor subagent with model `grok-4.7-high`. Prompt it with the issue, the TDD, the branch, and the package tests to run. It commits on that branch when the tests for the package pass. It does not open the PR.

**Reviewer.** Claude CLI, read-only. Run it from the repo so it can read the TDD and the diff:

```bash
/opt/homebrew/bin/claude --model opus \
  --disallowedTools "Bash,Edit,Write,NotebookEdit" \
  --dangerously-skip-permissions \
  --max-budget-usd 5 \
  --no-session-persistence \
  -p "<review prompt>"
```

The review prompt includes the issue body and `git diff main...<branch>`. Ask for a verdict whose first line is exactly `ACCEPT` or `CHANGES`. `CHANGES` is followed by the fixes, each one tied to a line of the issue. A question from Claude is not a verdict.

`required_permissions` for that command is `all`. A sandbox run does not count as a review.

## Loop

1. Builder implements.
2. Reviewer replies.
3. First line `ACCEPT`: stop. The coordinator opens the PR. Do not merge until the user asks.
4. First line `CHANGES`: send that review back to the same builder. It fixes only those points, then the reviewer sees the new diff.
5. Claude asked a question: ask the user. The builder does not pick an answer.
6. After four `CHANGES` rounds, stop and show the user the last review.

`LGTM`, a summary, or an `ACCEPT` that is not the first line is not acceptance. Run the review again and say the first line must be the verdict.

## What the reviewer is judging

The issue requirements and the TDD. A behavior the TDD does not ask for is a change only when the diff contradicts the TDD or the issue. The reviewer does not reopen a decision the TDD already closed.
