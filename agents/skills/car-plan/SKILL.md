---
name: car-plan
description: Plan one part of a car model, size it and ask the user who works (this model, Sonnet or DeepSeek), launch the worker, and accept or reject its result. Use when the user asks to build or improve a part of a car model, or to make the car work cheaper.
---

# Car plan

You are the planner. A worker does the edits in a loop: you, Sonnet or DeepSeek, as the user chooses. You spend tokens only on three things: the spec, the reference masks, and the review. Read only the tail of the worker log and terminal, not the full history.

The loop of the worker is in [`../car-iterate/SKILL.md`](../car-iterate/SKILL.md). Read it once, so that your spec gives the worker all its inputs.

## 1. Pick the part

Pick one part with a clear edge on the photos: the nose, the tail, a wheel arch, a window line. A part is too big if the worker needs more than about 40 tries. Split a big request into parts and run them one by one.

Before you size the part, do the checks of **Match the model to the photos** in `AGENTS.md`:

- **Camera**: check each view that you plan to use. If the camera of a view is wrong, do not use the view. If the part
  needs that view, the camera is the first task.
- **Shape**: check the body below the part. If it does not match the photos, the body is the first task, not the part.

Tell the user which task must come first, and why.

Name the task `<slug>-<part>`, for example `toyota-cresta-jzx90-nose`. Make the folder `.ai/tasks/<task>/`.

### Size the part and ask who works

Ask before any worktree, mask, spec or edit. Ask for each part, every time. A call of `/car-iterate` is not an answer.
A model that the user named in words is an answer: then do not ask.

Read the code of the part and look at the fault on the page. Then size the part:

- **Small**: one constant or one function, about 10 tries or less.
- **Medium**: a few functions, about 10 to 25 tries.
- **Large**: more than 25 tries. Split it into parts (see above) and size each part.

Ask with a question tool, or in a plain message. Give the context in the question: the part, the fault, the size and
its reason in one line. Offer these options:

- **A. Continue here.** You, the current model, do the loop of `car-iterate` yourself in the worktree. There is no handoff and no review step. It costs the most tokens per try.
- **B. Sonnet, medium effort.** A Claude Code session in an Orca tab: `claude --model sonnet --effort medium`. Use a wrapper file as below, with this command instead of `opencode run`.
- **C. DeepSeek v4.1 flash, maximum reasoning.** The cheapest per try. Run it with the variant `max`: `-m 'opencode-go/deepseek-v4.1-flash#max'` (see **Notes** in `AGENTS.md`).

Make a recommendation, not a choice, and give the reason:

- Start from the size. A small part costs less with A: a handoff adds a full spec and a review round, more than the few tries cost here.
- For a medium or large part, judge from the fault: how clear its edge is, how much a score can see. Do not pick the expensive option out of caution. A part with a clear edge and a score that sees the fault goes to C. Take B only when the fault is one the score does not see, or when a cheap worker already failed on this part.
- Mark one option as recommended and write one or two lines of why: what in this part decides it, and what it costs the user if you are wrong (a reject round, more tokens).
- Add a short note to each other option: when it would be the better choice. No long lists, no hedging.

The user can name another model or effort. Use it as written. Continue with step 2 after the answer.

## 2. Make the worktree and the tab

1. Create the worktree:
   `orca worktree create --name <task> --repo path:<repo root> --base-branch main --setup run --json`.
   Keep `path` and `branch` from the answer.
2. Link the shared folders into the worktree:
   `ln -s ../../../assets <path>/assets` and `ln -s ../../../3d-cars/node_modules <path>/node_modules`.
3. Make sure that the repository root has the link `worktrees`. If it is missing, run `ln -s ../worktrees/3d-cars worktrees` in the repository root.
   The preview server then serves the worktree at `http://127.0.0.1:8765/worktrees/<task>/`.
4. Remember the active tab: `orca tab current --json`.
5. Create a tab for the worker: `orca tab create --url <worktree page> --json`. Keep `browserPageId`.
6. Switch back to the tab of step 4: `orca tab switch --page <id>`.
   Other agents use the active tab, so give the worker its own tab and keep the active tab unchanged.

## 3. Make the reference masks

The score compares the model silhouette with a mask of the car on the photo. The worker trusts the mask, so the mask must be correct. You make each mask one time. All later tasks reuse it.

Do this for each view of the part (`side`, `front`, `rear`) that passed the camera check of step 1:

1. Run `direnv exec . python tools/compare.py --page <page id> --url <worktree page> --view <view> --out .ai/tasks/<task>/masks`.
2. If the output starts with `MASK <path>`, the mask exists. Go to the next view.
3. Else the script writes a draft `<view>-photo-mask.png` from GrabCut. Look at the draft over the photo.
4. Fix the draft with a short OpenCV script: fill the missed parts (mirrors, light panels on a light wall) and cut the floor shadow under the sills.
5. Copy the fixed mask to the path in the `MASK` line, under `assets/<slug>/photos/masks/`.

The mask is complete when its edge follows the car edge on the photo within 2 px all around, wheels included.

Only views with the photo camera are valid. The Blender page shows `side` and `rear` without perspective: do not score
them until a camera with perspective replaces them. Its `front` view has the camera of the photo. In the Three.js model from iteration 3, the `front` view uses a perspective camera. Do not score it.

## 4. Write the spec

Write `.ai/tasks/<task>/spec.md` with these sections:

- **Goal**: the part and the visible result, in two or three sentences.
- **Where**: the worktree path, the page URL with `?view=` removed, the browser page id, and the branch.
- **Files**: the files the worker can change. List only the files of the part.
- **How to change**: the code pattern of this model. For Three.js, a change goes into a new iteration (`iterations.js`, `?it=N`), as in the history. For Blender, name the constants and functions of the part.
- **Build**: the build command, for example `blender -b --factory-startup -P cars/<slug>/blender/body.py`. Write `none` for Three.js.
- **Score**: one `compare.py` command for each view. Mark one view as the target view.
- **Lines**: the edges of the part on the photo, for each view, as points in photo pixels. Use the lines that the user drew, if they exist. Add the command that measures the largest difference between these edges and the model.
- **Baseline**: the `SCORE` lines and the largest line difference of each view before the work.
- **Target**: the largest line difference is 3 px or less in each view of **Lines**. Add silhouette numbers only if the part is on the silhouette. If 3 px is too far for one task, split the part. Do not set a weaker target.
- **Keep rule**: write that this rule replaces step 5 of the loop in `car-iterate`. Keep a change when the largest line difference of the target view is smaller, and each other view stays inside **Tolerance**.
- **Tolerance**: how much each other view can get worse, for example `iou -0.002` and line difference `+0.5 px`.
- **Facts**: pixel coordinates you measured on the photos that the score does not see: the column where a crease starts, the row of a lamp edge, the size of a gap.
- **Limit**: the number of tries, 40 by default.

The spec is complete when the worker can run the loop with no question. Check that each command in it runs as written.

## 5. Launch

Launch the worker that the user chose in step 1.

Before the launch, create `.ai/tasks/<task>/log.md` with these two lines. The worker reads the log first, so it must exist; the second line shows the format of a try.

```
# Log: <task>
try N | change | target iou, p95 | other views iou | kept or undone
```

For B and C launch the worker as **Run another agent or model** in `AGENTS.md` describes. Use these values:

- Model: the one the user chose. `opencode models` lists the models of `opencode`.
- Repository root of the wrapper: the worktree path.
- Prompt: `Read agents/skills/car-iterate/SKILL.md and follow it. The spec is <spec path>. The log is .ai/tasks/<task>/log.md.` Write full paths.

End the turn after the waiter starts. For A there is no waiter: do the loop, then go to step 6.

## 6. Review

When the waiter wakes you:

1. Read the last 40 lines of `.ai/tasks/<task>/log.md`.
2. Run the score and line commands of the spec yourself. Compare the numbers with the log.
3. Take one screenshot of the target view with the photo, and one of the free view near the angle of a photo from `left-side-front` or `left-side-rear`. Compare each with its photo. Look for faults the score does not see: dents, waves, broken normals, wrong details.
4. Read `git -C <worktree> diff main` only in the parts that the screenshots show as wrong.

Then pick one result:

- **Accept** when the largest line difference is 3 px or less in each view and the screenshots show no new faults. A better silhouette score is not a reason to accept. Go to step 7.
- **Reject** when a line difference is more than 3 px or the screenshots show a fault. Add a section `Review N` to the spec: what is wrong, where it is in photo pixels, and a new target if needed. Launch the worker again (step 5).
- **Stop** after three rejects of one part. Report to the user what stays wrong, in pixels for each view. Do not merge the part and do not start the next one.

## 7. Merge

1. Check `git status` in the repository root. If the main copy has uncommitted changes in the files of the part, stop. Report the conflict to the user.
2. Squash the branch into `main`: `git merge --squash <branch>`.
3. Add an entry to `docs/history.md` in the style of the earlier entries, with the scores and the largest line differences before and after. Do not put a difference of more than 3 px in «Что осталось»: such a part is not done.
4. Commit with a message in the style of the git log.
5. Remove the links of step 2.2. Then remove the worktree: `orca worktree rm --worktree path:<path> --delete-branch`.
6. Close the worker tab: `orca tab close --page <page id>`.
7. Move `.ai/tasks/<task>/` to `.ai/done/`.

_Last modified: 2026-12-22_
