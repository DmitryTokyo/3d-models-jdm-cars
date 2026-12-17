# Visual Coding Experiment

- Build a complete, working visual application from the user's prompt.
- Use HTML, CSS, and vanilla JavaScript.
- Do not use external libraries unless explicitly requested. Exception: you can use Three.js (npm package `three`).
  - Run `npm install` in the repository root if `node_modules/` is missing.
  - Map `three` to `node_modules/three/build/three.module.js` in an import map. Use a relative path.
  - Map `three/addons/` to `node_modules/three/examples/jsm/`.
  - Serve the page from the repository root, for example with `python3 -m http.server`. ES modules do not load from
    `file://`.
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