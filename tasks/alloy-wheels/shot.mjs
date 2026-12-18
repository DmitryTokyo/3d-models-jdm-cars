// usage: node shot.mjs <url> <outfile.png> [waitMs] [jsBeforeShot] [w] [h]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const url = process.argv[2];
const out = resolve(process.argv[3]);
const waitMs = Number(process.argv[4] || 3000);
const js = process.argv[5] && process.argv[5] !== '-' ? process.argv[5] : '';
const W = Number(process.argv[6] || 1280);
const H = Number(process.argv[7] || 800);
const port = 9400 + Math.floor(Math.random() * 400);
const profile = resolve(dirname(out), 'profile-' + port);
mkdirSync(profile, { recursive: true });

const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  `--window-size=${W},${H}`, '--hide-scrollbars', '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader', '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let killed = false;
function cleanup() {
  if (!killed) { killed = true; try { chrome.kill('SIGKILL'); } catch {} }
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
const watchdog = setTimeout(() => { console.log('timeout'); cleanup(); process.exit(2); }, 90000);
watchdog.unref();

try {
  let t;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      t = list.find((x) => x.type === 'page');
      if (t) break;
    } catch {}
    await sleep(100);
  }
  if (!t) throw new Error('no devtools target');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value !== undefined ? a.value : a.description).join(' '));
    if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description));
  };
  const send = (method, params = {}) => Promise.race([
    new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }),
    sleep(30000).then(() => { throw new Error('cdp timeout: ' + method); }),
  ]);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });
  await sleep(waitMs);
  if (js && js.startsWith('goto:')) {
    await send('Page.navigate', { url: js.slice(5) });
    await sleep(waitMs);
  } else if (js) {
    const r = await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
    await sleep(waitMs);
    if (r.result && r.result.exceptionDetails) console.log('js err:', JSON.stringify(r.result.exceptionDetails));
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, 20000);
  if (!shot.result || !shot.result.data) { console.log('shot failed:', JSON.stringify(shot)); process.exit(1); }
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, logs.length ? ('logs: ' + logs.join(' | ')) : '');
} catch (e) {
  console.log('ERR', e.message);
} finally {
  cleanup();
}
process.exit(0);
