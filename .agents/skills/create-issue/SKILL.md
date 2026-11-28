---
name: create-issue
description: >-
  Turns a requirement into a GitHub issue. Claude CLI asks the questions,
  offers options with one recommendation, and stops only when it has no
  questions left. It then writes the TDD, a UI spec when the UI changes, and
  the issue. Use when the user describes a feature, asks to open an issue, or
  asks for a TDD before implementation.
---

# Create an issue

The chat that receives the requirement coordinates. It does not invent the contract and it does not start the `implementation` skill in the same turn.

Claude CLI is the only author of the questions, the TDD, the UI spec, and the issue text. The coordinator carries the questions to the user and, once Claude is done, writes the files and creates the GitHub issue.

This is not the Orca workflow. Issues for this repo go to `tote-hq/changuito-dev3pack`.

## Interview

Send Claude the user's requirement, `hackathon-workflow`, and the paths of any TDD already in `docs/` that touches the same app. Pass the whole transcript on every later call. Do not let Claude edit the repo during the interview.

```bash
/opt/homebrew/bin/claude --model opus \
  --disallowedTools "Bash,Edit,Write,NotebookEdit" \
  --dangerously-skip-permissions \
  --max-budget-usd 5 \
  --no-session-persistence \
  -p "<prompt>"
```

Run it with `required_permissions: ["all"]`.

The first line of every Claude reply is `QUESTIONS` or `READY`.

`QUESTIONS` is a list. Each item is one decision, written in Spanish, with two or more options. Exactly one option is marked `(recomendada)`. Options are mutually exclusive. A value only the user knows (a name, a key, an amount) still has a recommended default when one exists.

Ask the user that list before calling Claude again. Use a multiple-choice question per item, with the recommended option first and `(Recommended)` on its label. Do not apply the recommendation because the user stayed silent. Do not merge two questions into one.

Send the chosen option back with the transcript. Repeat until the first line is `READY`.

`READY` means Claude has no questions left. The reply then contains the documents below, in English. If the first line is anything else, call Claude again and say the first line must be `QUESTIONS` or `READY`.

## Documents

Claude includes these in the `READY` reply. The coordinator writes them. It does not rewrite the decisions.

`docs/<slug>/TDD.md`

- What the user asked, in one short paragraph.
- Closed decisions. One bullet per answered question: the question, the options, which one Claude recommended, and which one the user chose.
- Behavior, data, and env. Name the app and the worker. Secrets stay names, never values.
- Issue table when the work is more than one issue. Each row names the file that owns that slice.

`docs/<slug>/tdd-<slice>.md` only when the index splits the work. One file per issue.

`docs/<slug>/ui-spec.md` only when a screen, a component, or copy changes. Shopper copy in Spanish and English. `apps/pay` stays English only. Say where the control sits and the `data-testid`. Do not add a mock HTML file unless the user asked for one.

Public text is English, including the TDD. The decision log quotes the Spanish question and the option the user chose.

## GitHub

Commit the docs on `docs/<slug>` and open one PR into `main`. Do not push to `main`. Do not merge.

Then create the issue or issues:

```bash
gh issue create --repo tote-hq/changuito-dev3pack \
  --title "<English title>" \
  --body "<body>"
```

The body is English. It states what is in scope, links the TDD path and the docs PR, and names the acceptance check. It does not restate the whole TDD. One issue per row of the issue table.

Tell the user the issue URL and the PR URL. Implementation waits until the docs are on `main` and the user asks for it.
