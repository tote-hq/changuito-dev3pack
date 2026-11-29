---
name: create-issue
description: >-
  Turns a requirement into a GitHub issue. Claude CLI asks the questions,
  offers options with one recommendation, and stops only when it has no
  questions left. The TDD is the issue description, with a UI section when a
  screen changes. Use when the user describes a feature, asks to open an
  issue, or asks for a TDD before implementation.
---

# Create an issue

The main chat follows the `delegate` skill. It launches one background subagent to run this skill and stays free. That subagent does not invent the contract and does not start the `implementation` skill.

Claude CLI is the only author of the questions and of the issue text. The TDD is that text. The coordinator carries the questions to the user and, once Claude is done, creates the GitHub issue. It does not commit a TDD file.

This is not the Orca workflow. Issues for this repo go to `tote-hq/changuito-dev3pack`.

## Interview

Send Claude the user's requirement, `hackathon-workflow`, and the bodies of open issues that touch the same app. Pass the whole transcript on every later call. Do not let Claude edit the repo during the interview.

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

`READY` means Claude has no questions left. The reply is the issue title and the issue body, in English. If the first line is anything else, call Claude again and say the first line must be `QUESTIONS` or `READY`.

## Issue body

The body is the TDD. The coordinator copies it into the issue. It does not rewrite the decisions and it does not save it as a file.

- What the user asked, in one short paragraph.
- Closed decisions. One bullet per answered question: the question, the options, which one Claude recommended, and which one the user chose.
- Behavior, data, and env. Name the app and the worker. Secrets stay names, never values.
- The acceptance check.

When a screen, a component, or copy changes, add a `UI` section in that same body. Shopper copy in Spanish and English. `apps/pay` stays English only. Say where the control sits and the `data-testid`. Do not add a mock HTML file unless the user asked for one.

One issue per slice. Each body is complete on its own. Public text is English. The decision log quotes the Spanish question and the option the user chose.

## GitHub

```bash
gh issue create --repo tote-hq/changuito-dev3pack \
  --title "<English title>" \
  --body "<the TDD>"
```

Do not commit the TDD. Do not open a pull request for it.

Tell the user the issue URL. If the user asked for fast lane, the next skill is `fast-lane`, not `implementation`. Otherwise implementation starts from that issue when the user asks for it.
