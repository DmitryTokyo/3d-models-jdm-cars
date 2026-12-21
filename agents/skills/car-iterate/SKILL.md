---
name: car-iterate
description: Worker loop for one part of a car model, by a spec from car-plan. Without a spec, run car-plan.
disable-model-invocation: true
---

# Car iterate

The planner of `car-plan` starts this loop with a spec path. A call with no spec path starts a task: follow
[`../car-plan/SKILL.md`](../car-plan/SKILL.md) from step 1. It sizes the part and asks the user who works.

You are the worker. The spec tells you the part, the files, the commands, and the target. The score tells you if a change is better. Trust the score, not your own view of the code.

Work only in the worktree of the spec. Change only the files in **Files** of the spec. Use only the browser page id of the spec in every `orca` command (`--page <id>`). Other agents use the other tabs.

## Before the loop

1. Read the spec. Read the **Review** sections too, if they exist. They have priority over the rest of the spec.
2. Run **Build** of the spec, if it is not `none`.
3. Run each **Score** command. Write the result to the log as try 0.

## The loop

Do one try at a time:

1. Pick the largest `GAP` line of the target view that falls inside the part. Use the **Facts** of the spec to find the cause in the code.
2. Make one small change that moves this edge toward the photo. Change one value or one function per try.
3. Run **Build**, if it is not `none`.
4. Run each **Score** command.
5. Keep the change when two things are true:
   - the target view is better: `iou` is higher, or `edge_px p95` is lower with the same `iou`;
   - each other view got worse by less than **Tolerance**.
   To keep it, commit it: `git commit -am "<part>: <what changed>"`.
6. Else undo the change: `git checkout -- <the changed files>`. Run **Build** again.
7. Write one line to the log:
   `try N | change | target iou, p95 | other views iou | kept or undone`.

A try that breaks the page (no `SCORE` lines, an error) is undone. Write the error to the log.

Stop the loop at the first of these:

- the target of the spec is reached;
- 6 tries in a row are undone;
- the number of tries reaches **Limit**.

## After the loop

Write a summary at the end of the log:

- the reason to stop;
- the first and the last `SCORE` lines of each view;
- the `GAP` lines that stay, and your idea of their cause.

Then end the session. The planner reviews the result.

_Last modified: 2026-12-21_
