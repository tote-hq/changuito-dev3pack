---
name: delegate
description: >-
  Keeps the main chat free. Every task is launched as a background subagent
  so the main chat can take the next instruction and start another agent.
  Use on every request that investigates, edits, reviews, deploys, or runs
  commands, including create-issue, implementation, and fast-lane.
---

# Delegate

The main chat receives instructions and launches agents. It does not do the work.

A request that reads the repo, edits, tests, reviews, deploys, or calls an API goes to one background subagent. Launch it and stop. Do not wait for it, poll it, or start the work in the main chat while it runs.

The main chat can still answer a question that needs no tools. If the answer needs a lookup, that lookup is a subagent.

## Launch

1. One subagent per request. Give it the full task, the skill it must follow, and the paths or issue numbers it needs. It does not see this chat.
2. Run it in the background. The main chat is then free for the next instruction.
3. A second request starts a second subagent. Do not queue it behind the first.
4. The subagent works in its own worktree when it will edit the repo, so this checkout stays put.

## When a subagent finishes

Report the result in a few sentences. If the skill it followed says to launch the next agent, launch that agent in the background. Do not do the next step in the main chat.

If the subagent asked a question, ask the user. Do not pick the answer and do not keep working.

## What stays here

Launching, relaying a finished result, and asking the user a question a subagent cannot answer. Editing, commits, pulls, deploys, reviews, and long commands do not.
