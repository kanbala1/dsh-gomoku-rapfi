/** Persistent local bridge to the bundled official Rapfi engine (Gomocup/Piskvork protocol, GPLv3). */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD_SIZE, BLACK, WHITE, EMPTY } from '../shared/rules.js';

const HOST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_DIR = existsSync(path.join(HOST_DIR, 'engine'))
  ? path.join(HOST_DIR, 'engine')
  : path.resolve(HOST_DIR, '..', '..', 'engine');
const ENGINE_EXE = path.join(ENGINE_DIR, 'pbrain-rapfi-windows-sse.exe');
// Never hand the engine the whole Harness environment: it may contain API keys
// or session secrets. Rapfi only needs Windows' system directory and temp dirs.
const ENGINE_ENV = Object.fromEntries(
  ['SystemRoot', 'WINDIR', 'TEMP', 'TMP']
    .map(key => [key, process.env[key]])
    .filter(([, value]) => typeof value === 'string' && value.length > 0),
);

let child = null;
let pending = null;
let stdoutBuffer = '';
let queue = Promise.resolve();
let active = false;

function finishPending(text) {
  const current = pending;
  if (current === null) return;
  pending = null;
  if (current.timer !== null) clearTimeout(current.timer);
  current.resolve(text);
}

function ensureEngine() {
  if (process.platform !== 'win32' || !existsSync(ENGINE_EXE)) return null;
  if (child !== null && child.exitCode === null && !child.killed) return child;
  stdoutBuffer = '';
  const proc = spawn(ENGINE_EXE, [], { cwd: ENGINE_DIR, env: ENGINE_ENV, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  proc._rapfiStarted = false;
  child = proc;
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', data => {
    if (child !== proc) return;
    stdoutBuffer += data;
    let at;
    while ((at = stdoutBuffer.indexOf('\n')) >= 0) {
      const line = stdoutBuffer.slice(0, at).trim();
      stdoutBuffer = stdoutBuffer.slice(at + 1);
      const match = /^(\d{1,2}),(\d{1,2})$/.exec(line);
      if (!match || pending === null) continue;
      const row = Number(match[1]);
      const col = Number(match[2]);
      const request = pending;
      if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE
        && request.board[row * BOARD_SIZE + col] === EMPTY) {
        finishPending(`Rapfi 在本地计算后推荐参考点 (${row},${col})。这是你查阅的引擎棋谱参考，最终落点仍由你 DeepSeek 决定并与自己的判断核对。`);
      }
    }
  });
  const onGone = () => {
    if (child !== proc) return;
    child = null;
    finishPending('');
  };
  proc.on('error', onGone);
  proc.on('exit', onGone);
  proc.stdin.on('error', onGone);
  return proc;
}

/** Start the engine process as soon as the user ticks the option; it stays alive between moves. */
export function startRapfi() {
  active = true;
  try {
    return ensureEngine() !== null;
  } catch {
    return false;
  }
}

/** Stop and release the process when the user unticks the option or the plugin is disposed. */
export function stopRapfi() {
  active = false;
  const proc = child;
  child = null;
  finishPending('');
  if (proc !== null) {
    try { proc.stdin.write('END\r\n'); } catch { /* ignore */ }
    try { proc.stdin.end(); } catch { /* ignore */ }
    try { proc.kill(); } catch { /* ignore */ }
  }
}

function runOnce(board, aiColor, timeMs) {
  return new Promise(resolve => {
    // A queued request belongs to the session state at enqueue time. If the
    // user unchecked the option before it got its turn, do not wake a new engine.
    if (!active) { resolve(''); return; }
    let proc;
    try { proc = ensureEngine(); } catch { proc = null; }
    if (proc === null) { resolve(''); return; }
    const token = {
      board,
      resolve,
      timer: null,
    };
    pending = token;
    token.timer = setTimeout(() => {
      if (pending === token) finishPending('');
      // A stuck engine is killed so the next tick/request can spawn a clean one.
      try { proc.kill(); } catch { /* ignore */ }
    }, timeMs + 6500);
    try {
      const aiValue = aiColor === 'black' ? BLACK : WHITE;
      const stones = [];
      for (let i = 0; i < board.length; i += 1) {
        if (board[i] !== EMPTY) stones.push(`${Math.floor(i / BOARD_SIZE)},${i % BOARD_SIZE},${board[i] === aiValue ? 1 : 2}`);
      }
      const ask = stones.length === 0 && aiColor === 'black'
        ? ['BEGIN']
        : ['BOARD', ...stones, 'DONE'];
      const commands = [
        proc._rapfiStarted ? 'RESTART' : `START ${BOARD_SIZE}`,
        'INFO rule 0',
        'INFO thread_num 1',
        `INFO timeout_turn ${timeMs}`,
        'INFO timeout_match 30000',
        ...ask,
      ];
      proc._rapfiStarted = true;
      proc.stdin.write(commands.join('\r\n') + '\r\n');
    } catch {
      finishPending('');
    }
  });
}

/**
 * Ask the already-running Rapfi for one reference move. Calls are serialized so
 * concurrent sessions cannot interleave protocol commands in the same process.
 * The returned text is only a reference; DeepSeek still chooses the final move.
 */
export function consultRapfi(board, aiColor, timeMs = 700) {
  const task = () => runOnce(board, aiColor, timeMs).catch(() => '');
  queue = queue.then(task, task);
  return queue;
}
