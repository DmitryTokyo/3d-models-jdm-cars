# Visual Coding Experiment

- This session runs in Orca. Use the `orca` CLI for its built-in browser, terminal tabs, and another agent running in a tab; confirm it by launching that agent and reading its terminal (see **Run another agent or model** below).
- Build a complete, working visual application from the user's prompt.
- Use HTML, CSS, and vanilla JavaScript.
- Do not use external libraries unless explicitly requested. Exception: you can use Three.js (npm package `three`).
  - Run `npm install` in the repository root if `node_modules/` is missing.
  - Map `three` to `node_modules/three/build/three.module.js` in an import map. Use a relative path.
  - Map `three/addons/` to `node_modules/three/examples/jsm/`.
- Use a single preview server for this repository at `http://127.0.0.1:8765/`. Check it before starting a server.
  - Reuse it for all pages and links. Leave it running after verification.
  - If the port is free, serve the repository root on 8765 with `Cache-Control: no-store`
    (for example, `python3 .tmp/serve.py 8765` if available).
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

- Create and modify files only within your assigned working directory. The exception is `.tmp/`.
- Put all temporary files (scripts, test files, screenshots, browser profiles) in `.tmp/` in the repository root.
  Do not use other folders on the computer. Create `.tmp/` if it is missing.
- Delete your temporary files when you no longer need them. Do not delete files of other agents.
- Choose the project structure and number of files yourself.
## Run another agent or model

To run another agent (for example a sub-agent with a different model), start it in an Orca terminal tab.
Do not use `nohup` or a hidden background process. The user must see the agent work.

1. List the models: `opencode models`. Example id: `opencode-go/deepseek-v4.1-flash`.
2. Put the prompt in `.tmp/<name>-prompt.txt`. Write a wrapper `.tmp/<name>-run.sh` (`chmod +x`):
   `cd <repo root>`, then `opencode run --auto --thinking -m <model> "$(cat .tmp/<name>-prompt.txt)"`,
   then `echo "FINISHED $(date +%s)"`. A file avoids quoting problems.
3. Save the start time: `date +%s > .tmp/<name>-start`.
4. Start the tab:
   `orca terminal create --worktree path:<repo root> --title "<name>" --command ".tmp/<name>-run.sh" --keep-open --focus --json`.
   Keep the `handle` from the answer.
5. Start a background waiter with the shell tool (`background: true`) that returns at once and ends when
   `orca terminal read --terminal <handle>` shows `FINISHED`. For example:
   `for i in $(seq 1 360); do if orca terminal read --terminal <handle> 2>&1 | grep -q FINISHED; then echo DONE; exit 0; fi; sleep 10; done; echo TIMEOUT`.
   End the turn after starting it with a short note: model, tab title and start time. The user can talk to you
   while the agent works; the harness resumes you when the waiter exits. Do not sit in a foreground polling loop.
6. When the waiter wakes you, read the tail of the terminal for the agent's summary, compare the `FINISHED`
   epoch with `.tmp/<name>-start`, and check the result with `git status` and `git diff`.

Notes:
- The agent itself runs only in the Orca tab, so the user sees it. The waiter is a separate background shell
  that only watches that tab.
- `orca agent launch --agent opencode ...` fails with `agent_launch_pane_already_live` when the first pane
  of the workspace is busy. Use `orca terminal create` instead.
- `orca agent launch --effort` is refused for `deepseek-v4.1-flash` (no effort levels). The model runs with its default.
  `opencode run -m <model>#<variant>` accepts any variant name without an error, so it proves nothing.
- Two agents in one folder edit the same files. For a parallel run, use `orca worktree create --agent`.

## Where images are

- Reference photos of the car: `photos/<section>/`, e.g. `photos/left-side-rear/cresta-10.jpg`. Photos are
  gitignored and served by the preview server.
- An image attached to a chat message is not a file on disk in the repo. Orca saves the original in
  `~/Library/Application Support/orca/agent-session-attachments/<uuid>/orca-paste-<ms>-<uuid>.png`; the newest
  `orca-paste-*` file is the attachment just sent. Do not search the disk for a separate copy.
- The compressed copy sent to the model is in `~/.local/share/opencode/opencode.db`, table `session_message`,
  `data` of the message (JSON): `files[].data` is base64. Read the database with `mode=ro`.

## Reports

- Do not write that you did not push to the remote repository. The user knows this.
