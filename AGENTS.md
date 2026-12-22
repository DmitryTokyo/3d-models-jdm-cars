# Visual Coding Experiment

- This session runs in Orca. Use the `orca` CLI for its built-in browser, terminal tabs, and another agent running in a tab; confirm it by launching that agent and reading its terminal (see **Run another agent or model** below).
- Build a complete, working visual application from the user's prompt.
- Use HTML, CSS, and vanilla JavaScript.
- Do not use external libraries unless explicitly requested. Exception: you can use Three.js (npm package `three`).
  - Run `npm install` in the repository root if `node_modules/` is missing.
  - Map `three` to `node_modules/three/build/three.module.js` in an import map. Use a relative path.
  - Map `three/addons/` to `node_modules/three/examples/jsm/`.
- Use a single preview server for this repository at `http://127.0.0.1:8765/`. See **Start of work** below.
  - Reuse it for all pages and links. Leave it running after verification.
  - Never start a preview on another port. If another project owns 8765, report the conflict and leave it running.
  - Stop any duplicate preview servers you started for this repository. Leave other projects alone.
- Prioritize visual quality, smooth animations, and attention to detail.
- Make the result responsive and visually appealing.
- Add meaningful interactions where appropriate.
- Do not ask clarifying questions; make reasonable design decisions.
- Run the application and verify that it works.
- Show pages to the user in the Orca built-in browser: `orca tab create --url <url> --focus`. Do not use `open` or an
  external browser. Also give the link in your answer.
- Fix any errors found during verification.
- Keep the implementation simple and self-contained.

## Workspace

This repository is in the workspace `/Users/andimeon/dev/projects/3d-cars-workspace`. The workspace has these folders:

- `worktrees/`: git worktrees of this repository. Create each new worktree here.
- `assets/`: large files outside git, one folder for each car (see **Where images are**).
- `secrets/.env`: secrets. `.envrc` loads them. Do not commit secrets.
- `.venv/`: the Python environment of the repository and all worktrees. uv manages it.
- `.ai/`: local agent files outside git.

## Agent files

Keep all agent files in `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/`. Do not put them in the repository.

- Put temporary files in `.ai/.tmp/`.
- Keep the files of a task in `.ai/tasks/<task>/` while you work on it.
- Move the task folder to `.ai/done/` when the task is finished.

When a skill or a rule names `.ai/`, use `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/`.

## Start of work

Do these steps first, before any screenshot. Use these commands as written. Do not search for other ports, servers or
libraries.

1. Check the preview server:
   `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8765/tools/serve.py`.
   - `200`: the server of this repository runs. Use it.
   - `000`: the port is free. Start the server in an Orca tab:
     `orca terminal create --worktree path:<repo root> --title preview --command "python3 tools/serve.py 8765" --keep-open --json`.
     Then check again.
   - Other code: another project owns 8765. Report the conflict.
2. Run `npm install` if `node_modules/` is missing.
3. Python runs in the uv environment `/Users/andimeon/dev/projects/3d-cars-workspace/.venv`. The `.envrc` file selects it through direnv.
   The `.envrc` file also runs `uv sync` if the environment is missing.

## Screenshots and image analysis

- Open a page: `orca tab create --url <url> --focus`. Wait about 6 seconds for the scene to render.
- Reload a page that is already open: `orca eval --expression "location.replace('<url>'); 1"`.
  Add `?v=<random>` to the URL to skip the cache.
- Take a screenshot: `orca screenshot --format png --json`. The `result.path` field has the file path.
  Copy the file to `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/` if you need it later.
- A screenshot is large. Before you look at it, crop it to the `#stage` element (its `getBoundingClientRect()`
  is in screenshot pixels) and scale it down to 900 px wide or less.
- The user can send a mark link of the Blender page (`?view=…&cam=…&box=…`). The button «Отметить» makes it:
  the page shows only the marked box, close, from the camera of the user. Open the link, take one screenshot,
  and look at it before you make your own views. The user's words in the message tell what is wrong there.
- A link can also have lines that the user drew: `yellow=`, `red=`, `green=`, `blue=` and `black=`, one parameter for
  each line. The values are points `x,y,x,y…` in pixels of the 1000 x 668 stage. In the views `side`, `front` and
  `rear` these are the pixels of the photo. Use the numbers as the border that the user sees, and compare the model with them.
- The `v3` page has the same lines. With `compare=1` in the views `side`, `front` and `rear` the points are pixels of the
  photo (1000 x 668). Without it the camera is free (`cam=`): `500,334` is the centre of the window, and 668 px is the
  height of a window that is wider than 1.45 : 1. Open the link to see the lines on their places in any window size.
- Read and analyze images (photos and screenshots) with `direnv exec . python <script>`.
  Your shell does not load direnv, so always start Python with `direnv exec .`. The environment has these packages:
  - Pillow (`from PIL import Image`): open, crop, resize, compare, and put images side by side.
  - numpy: pixel math and image differences.
  - OpenCV (`import cv2`, headless): edges, contours, and feature detection.
- Do not use the system `python3` for images. It has none of these packages.
- To add a package, run `direnv exec . uv add <package>`. It writes the package to `pyproject.toml`.

- Create and modify files only within your assigned working directory. The exception is `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/`.
- Put all temporary files (scripts, test files, screenshots, browser profiles) in `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/`.
  Do not use other folders on the computer. Create the folder if it is missing.
- Delete your temporary files when you no longer need them. Do not delete files of other agents.
- Choose the project structure and number of files yourself.

## Match the model to the photos

Obey these rules when you build or change a part of a car. Do the steps in this order.

1. **Camera first.** Before you use a view, compare the photo and the model at the wheels, the roof and the lamps.
   If one of them is more than 3 px off, find out if the camera or the shape is wrong. Use a second photo for this.
   If the camera is wrong, correct it first. Do not build from that view, and do not move a part to hide the error.
   The Blender page shows `front` with the perspective camera of the photo (fit error up to 3.5 px). `side` and `rear`
   have no perspective, but their photos do. Until a perspective camera replaces them, do not measure sizes there and
   do not accept a part by these views. In `side`, parts near the camera come out about 5 % too large.
   The page shows control points of the `front` view with `?view=front&points=1` (`POINTS` in `viewer.js`).
2. **Shape before details.** Put a part on the body only when the body below it matches the photos from the side,
   from the end (front or rear) and at an angle. Do not fit a part to a wrong body.
3. **Compare lines, not only the silhouette.** The score of `tools/compare.py` does not see lamps, seams or folds
   inside the silhouette. Compare the edges of the part with the photo, or with the lines that the user drew.
   Report the largest difference in pixels for each view. The limit is 3 px on the 1000 x 668 stage.
4. **No match, not done.** If a difference is more than the limit, the part is not done. Do not move the difference to
   «Что осталось» and continue with the next part. Correct it, or tell the user and stop.

## Run another agent or model

To run another agent (for example a sub-agent with a different model), start it in an Orca terminal tab.
Do not use `nohup` or a hidden background process. The user must see the agent work.

1. List the models: `opencode models`. Example id: `opencode-go/deepseek-v4.1-flash`.
2. Put the prompt in `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-prompt.txt`. Write a wrapper `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-run.sh` (`chmod +x`):
   `cd <repo root>`, then `opencode run --auto --thinking -m <model> "$(cat /Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-prompt.txt)"`,
   then `echo "FINISHED $(date +%s)"`. A file avoids quoting problems.
3. Save the start time: `date +%s > /Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-start`.
4. Start the tab:
   `orca terminal create --worktree path:<repo root> --title "<name>" --command "/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-run.sh" --keep-open --focus --json`.
   Keep the `handle` from the answer.
5. Start a background waiter with the shell tool (`background: true`) that returns at once and ends when
   `orca terminal read --terminal <handle>` shows `FINISHED`. For example:
   `for i in $(seq 1 360); do if orca terminal read --terminal <handle> 2>&1 | grep -q FINISHED; then echo DONE; exit 0; fi; sleep 10; done; echo TIMEOUT`.
   End the turn after starting it with a short note: model, tab title and start time. The user can talk to you
   while the agent works; the harness resumes you when the waiter exits. Do not sit in a foreground polling loop.
6. When the waiter wakes you, read the tail of the terminal for the agent's summary, compare the `FINISHED`
   epoch with `/Users/andimeon/dev/projects/3d-cars-workspace/.ai/.tmp/<name>-start`, and check the result with `git status` and `git diff`.

Notes:
- The agent itself runs only in the Orca tab, so the user sees it. The waiter is a separate background shell
  that only watches that tab.
- `orca agent launch --agent opencode ...` fails with `agent_launch_pane_already_live` when the first pane
  of the workspace is busy. Use `orca terminal create` instead.
- The reasoning level of an `opencode` model is its variant: `-m <model>#<variant>`. For maximum reasoning of
  DeepSeek, use `opencode run --auto --thinking -m 'opencode-go/deepseek-v4.1-flash#max' ...`
  (interactive: `opencode mini --model 'opencode-go/deepseek-v4.1-flash#max'`).
  An unknown variant stops with `Variant unavailable`. To check the variant of a run, read
  `json_extract(data, '$.model.variant')` of its messages in the table `session_message` of
  `~/.local/share/opencode/opencode.db` (open it with `mode=ro`).
- `orca agent launch --effort` is refused for `deepseek-v4.1-flash`. Use `opencode run` with the variant instead.
- Two agents in one folder edit the same files. For a parallel run, use `orca worktree create --agent`.

## Where images are

- Each car has a slug, for example `toyota-cresta-jzx90` (Toyota Cresta JZX90). Keep its files in these folders:
  - `cars/<slug>/threejs/`: the Three.js model. Page: `http://127.0.0.1:8765/cars/<slug>/threejs/`.
  - `cars/<slug>/blender/`: the Blender model (scripts and `.blend` files), when it exists.
  - `assets/<slug>/photos/<section>/`: reference photos, for example
    `assets/toyota-cresta-jzx90/photos/left-side-rear/cresta-10.jpg`.
  - `assets/<slug>/videos/` and other large files of the car, for example `.glb` exports.
- `assets` in the repository root is a gitignored link to the workspace `assets/` folder. The preview server serves
  the photos through it. If the link is missing, create it: `ln -s ../assets assets`.
- An image attached to a chat message is not a file on disk in the repo. Orca saves the original in
  `~/Library/Application Support/orca/agent-session-attachments/<uuid>/orca-paste-<ms>-<uuid>.png`; the newest
  `orca-paste-*` file is the attachment just sent. Do not search the disk for a separate copy.
- The compressed copy sent to the model is in `~/.local/share/opencode/opencode.db`, table `session_message`,
  `data` of the message (JSON): `files[].data` is base64. Read the database with `mode=ro`.

## Reports

- Do not write that you did not push to the remote repository. The user knows this.

## Skills

- All skills of this repository are in `agents/skills/`. The link `.claude/skills` makes them visible to Claude Code.
- To build or improve a part of a car, use `agents/skills/car-plan/SKILL.md`.
  The planner writes a spec, a cheap model makes the edits, and the planner reviews the result.
- `tools/compare.py` scores a model view against its photo by the silhouette. Run it with `--help` for the options.
