/** Per-session, locally durable game state and the one-at-a-time White move request. */
import {
  BOARD_SIZE, CELL_COUNT, EMPTY, BLACK, WHITE,
  createEmptyBoard, countStones, hasAnyFive, isBoardFull, isValidBoard,
  isValidPosition, winningLineAt,
} from '../shared/rules.js';
import { CHANNEL, MOVE_ENDPOINT, SCHEMA_VERSION } from '../shared/protocol.js';

export const STORAGE_PREFIX = 'dsh.gomoku.e6f9a8ea-267b-46e7-a095-b67eb5a16f02.v1.';
export const LEVELS = ['steady', 'deep', 'extreme'];
export const COLORS = ['black', 'white'];
const DEFAULT_LEVEL = 'steady';
const PROGRESS_ENDPOINT = 'progress';
const PROGRESS_INTERVAL_MS = 220;
const BOOK_HEARTBEAT_MS = 2500;

export function storageKey(sessionId) {
  return `${STORAGE_PREFIX}${sessionId}`;
}

export function levelStorageKey(sessionId) {
  return `${STORAGE_PREFIX}level.${sessionId}`;
}

/** Marks conversations where Gomoku was auto-opened while they were still brand new. */
export function autoOpenStorageKey(sessionId) {
  return `${STORAGE_PREFIX}auto.${sessionId}`;
}

export function freshState(humanColor = 'black') {
  return {
    board: createEmptyBoard(),
    status: 'playing',
    winLine: null,
    lastMove: null,
    humanColor: humanColor === 'white' ? 'white' : 'black',
    teaseStreak: 0,
    teaseTotal: 0,
    fourTauntStreak: 0,
  };
}

export function aiColorFor(humanColor) {
  return humanColor === 'white' ? 'black' : 'white';
}

export function isAiTurn(board, humanColor) {
  const counts = countStones(board);
  return humanColor === 'white'
    ? counts.black === counts.white
    : counts.black === counts.white + 1;
}

function colorAt(color) {
  return color === 'black' ? BLACK : WHITE;
}

function immediateWinningPoints(board, player) {
  const work = board.slice();
  const points = [];
  for (let index = 0; index < work.length; index += 1) {
    if (work[index] !== EMPTY) continue;
    work[index] = player;
    if (winningLineAt(work, index, player) !== null) points.push(index);
    work[index] = EMPTY;
  }
  return points;
}

/** Whether the stone just placed created a contiguous line of exactly four (not already five). */
function createsFour(board, index, player) {
  const row = Math.floor(index / BOARD_SIZE);
  const col = index % BOARD_SIZE;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    let count = 1;
    for (const sign of [-1, 1]) {
      let r = row + sign * dr;
      let c = col + sign * dc;
      while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === player) {
        count += 1;
        r += sign * dr;
        c += sign * dc;
      }
    }
    if (count === 4) return true;
  }
  return false;
}

/** Rebuild the derived status from the persisted board and reject inconsistent snapshots. */
export function reviveState(value) {
  if (value === null || typeof value !== 'object' || value.version !== SCHEMA_VERSION) return null;
  const board = value.board;
  if (!isValidBoard(board)) return null;
  const humanColor = value.humanColor === 'white' ? 'white' : 'black';
  const teaseStreak = Number.isInteger(value.teaseStreak) && value.teaseStreak >= 0 ? value.teaseStreak : 0;
  const teaseTotal = Number.isInteger(value.teaseTotal) && value.teaseTotal >= 0 ? value.teaseTotal : 0;
  const fourTauntStreak = Number.isInteger(value.fourTauntStreak) && value.fourTauntStreak >= 0 ? value.fourTauntStreak : 0;
  const counts = countStones(board);
  if (counts.black !== counts.white && counts.black !== counts.white + 1) return null;
  if (counts.black + counts.white === 0) {
    if (value.lastMove !== null || value.status !== 'playing' || value.winLine !== null) return null;
    return freshState(humanColor);
  }
  const lastMove = value.lastMove;
  if (!Number.isInteger(lastMove) || lastMove < 0 || lastMove >= CELL_COUNT) return null;
  const lastPlayer = board[lastMove];
  if (lastPlayer === EMPTY) return null;
  if (counts.black === counts.white + 1 && lastPlayer !== BLACK) return null;
  if (counts.black === counts.white && lastPlayer !== WHITE) return null;
  const winLine = winningLineAt(board, lastMove, lastPlayer);
  if (winLine === null && hasAnyFive(board)) return null;
  const status = winLine !== null ? (lastPlayer === colorAt(humanColor) ? 'won' : 'lost')
    : isBoardFull(board) ? 'draw' : 'playing';
  if (value.status !== status) return null;
  return { board: board.slice(), status, winLine, lastMove, humanColor, teaseStreak, teaseTotal, fourTauntStreak };
}

function newSnapshot(state, phase, error, saveFailed, thinkingText, thinkingElapsedMs, level, bookEnabled, closePrompt) {
  return { state, phase, error, saveFailed, thinkingText, thinkingElapsedMs, level, bookEnabled, closePrompt };
}

class GameStore {
  constructor(sessionId, connection) {
    this.sessionId = sessionId;
    this.connection = connection;
    this.listeners = new Set();
    this.pending = null;
    this.disposed = false;
    this.phase = 'idle';
    this.error = null;
    this.saveFailed = false;
    this.thinkingText = '';
    this.thinkingElapsedMs = 0;
    this.level = this.loadLevel();
    this.bookEnabled = this.loadBook();
    this.closePrompt = null;
    this.approvedCloseTab = null;
    this.bookHeartbeat = null;
    this.state = this.load();
    this.snapshot = newSnapshot(this.state, this.phase, this.error, this.saveFailed, this.thinkingText, this.thinkingElapsedMs, this.level, this.bookEnabled, this.closePrompt);
    this.getSnapshot = this.getSnapshot.bind(this);
    this.subscribe = this.subscribe.bind(this);
    this.start = this.start.bind(this);
    this.retry = this.retry.bind(this);
    this.newGame = this.newGame.bind(this);
    this.place = this.place.bind(this);
    this.setLevel = this.setLevel.bind(this);
    this.setBookEnabled = this.setBookEnabled.bind(this);
    this.setHumanColor = this.setHumanColor.bind(this);
    this.stop = this.stop.bind(this);
    this.cancelTabClose = this.cancelTabClose.bind(this);
    this.startBookHeartbeat = this.startBookHeartbeat.bind(this);
    if (this.bookEnabled) this.startBookHeartbeat();
  }

  load() {
    try {
      const storage = globalThis.localStorage;
      const raw = storage.getItem(storageKey(this.sessionId));
      if (raw === null) return freshState();
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      const revived = reviveState(parsed);
      if (revived !== null) return revived;
      try {
        storage.removeItem(storageKey(this.sessionId));
      } catch {
        // A fresh in-memory board remains usable even when old data cannot be cleared.
      }
      return freshState();
    } catch {
      this.saveFailed = true;
      return freshState();
    }
  }

  loadLevel() {
    try {
      const stored = globalThis.localStorage.getItem(levelStorageKey(this.sessionId));
      return LEVELS.includes(stored) ? stored : DEFAULT_LEVEL;
    } catch {
      return DEFAULT_LEVEL;
    }
  }

  loadBook() {
    try {
      return globalThis.localStorage.getItem(`${STORAGE_PREFIX}book.${this.sessionId}`) === '1';
    } catch {
      return false;
    }
  }

  persist() {
    try {
      globalThis.localStorage.setItem(storageKey(this.sessionId), JSON.stringify({
        version: SCHEMA_VERSION,
        board: this.state.board,
        status: this.state.status,
        winLine: this.state.winLine,
        lastMove: this.state.lastMove,
        humanColor: this.state.humanColor,
        teaseStreak: this.state.teaseStreak,
        teaseTotal: this.state.teaseTotal,
        fourTauntStreak: this.state.fourTauntStreak,
      }));
      this.saveFailed = false;
    } catch {
      this.saveFailed = true;
    }
  }

  publish() {
    this.snapshot = newSnapshot(
      this.state, this.phase, this.error, this.saveFailed,
      this.thinkingText, this.thinkingElapsedMs, this.level, this.bookEnabled, this.closePrompt,
    );
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        console.error('[gomoku] view update failed', error);
      }
    }
  }

  subscribe(listener) {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot() {
    return this.snapshot;
  }

  /** Change the thinking level for the next move; ignored while White is busy. */
  setLevel(level) {
    if (this.disposed || this.pending !== null || !LEVELS.includes(level) || level === this.level) return false;
    this.level = level;
    try {
      globalThis.localStorage.setItem(levelStorageKey(this.sessionId), level);
    } catch {
      this.saveFailed = true;
    }
    this.publish();
    return true;
  }

  /** Tell the Host to keep Rapfi alive while this session has the book enabled, or release it when unticked. */
  async syncBookEngine(enabled, attempt = 0) {
    try {
      const reply = await this.connection.rpc.call(CHANNEL, 'book', { sessionId: this.sessionId, enabled: Boolean(enabled) });
      if (reply === null || typeof reply !== 'object' || reply.ok === false) throw new Error('book sync failed');
    } catch {
      // 插件热更新/页面刚挂载时，新的 Host 可能还没就绪：仅在开关状态没变时短暂重试。
      if (!this.disposed && this.bookEnabled === Boolean(enabled) && attempt < 5) {
        setTimeout(() => {
          if (!this.disposed && this.bookEnabled === Boolean(enabled)) void this.syncBookEngine(enabled, attempt + 1);
        }, 700 * (attempt + 1));
      }
    }
  }

  /** Toggle the local opening/tactics-book reference for future moves in this session. */
  setBookEnabled(enabled) {
    if (this.disposed || this.pending !== null || typeof enabled !== 'boolean' || enabled === this.bookEnabled) return false;
    this.bookEnabled = enabled;
    try {
      globalThis.localStorage.setItem(`${STORAGE_PREFIX}book.${this.sessionId}`, enabled ? '1' : '0');
    } catch {
      this.saveFailed = true;
    }
    this.publish();
    if (enabled) {
      this.startBookHeartbeat();
    } else {
      this.stopBookHeartbeat();
      void this.syncBookEngine(false);
    }
    return true;
  }

  /** Keep the Host's Rapfi registration alive across page/plugin reloads while this session is ticked. */
  startBookHeartbeat() {
    if (this.disposed || !this.bookEnabled) return;
    if (this.bookHeartbeat === null) {
      void this.syncBookEngine(true);
      this.bookHeartbeat = setInterval(() => {
        if (this.disposed || !this.bookEnabled) {
          this.stopBookHeartbeat();
          return;
        }
        // Idempotent: if the Host was hot-reloaded and lost its in-memory set,
        // this tick restores the registration and respawns Rapfi automatically.
        void this.syncBookEngine(true);
      }, BOOK_HEARTBEAT_MS);
    }
  }

  stopBookHeartbeat() {
    if (this.bookHeartbeat !== null) {
      clearInterval(this.bookHeartbeat);
      this.bookHeartbeat = null;
    }
  }

  /** Choose a side only before the first stone or after a finished game; changing side starts a new game. */
  setHumanColor(color) {
    if (this.disposed || this.pending !== null || !COLORS.includes(color) || color === this.state.humanColor) return false;
    const counts = countStones(this.state.board);
    if (counts.black + counts.white > 0 && this.state.status === 'playing') return false;
    this.state = freshState(color);
    this.phase = 'idle';
    this.error = null;
    this.thinkingText = '';
    this.thinkingElapsedMs = 0;
    this.persist();
    this.publish();
    if (isAiTurn(this.state.board, color)) void this.requestAiMove();
    return true;
  }

  /** Resume an interrupted White turn when a visible board mounts. Idempotent. */
  start() {
    if (this.disposed || this.pending !== null || this.phase !== 'idle') return;
    void this.syncBookEngine(this.bookEnabled);
    if (this.state.status === 'playing' && isAiTurn(this.state.board, this.state.humanColor)) {
      void this.requestAiMove();
    }
  }

  retry() {
    if (this.disposed || this.pending !== null || this.phase !== 'error') return;
    if (this.state.status === 'playing' && isAiTurn(this.state.board, this.state.humanColor)) {
      void this.requestAiMove();
    }
  }

  /** Stop only the current thought, keeping the board and the text already shown. */
  stop() {
    if (this.disposed || this.pending === null) return;
    const pending = this.pending;
    this.pending = null;
    pending.abort();
    this.phase = 'error';
    this.error = { code: 'gomoku/stopped', detail: '' };
    this.publish();
  }

  newGame() {
    if (this.disposed) return;
    const pending = this.pending;
    this.pending = null;
    if (pending !== null) pending.abort();
    this.state = freshState(this.state.humanColor);
    this.phase = 'idle';
    this.error = null;
    this.thinkingText = '';
    this.thinkingElapsedMs = 0;
    this.persist();
    this.publish();
    if (isAiTurn(this.state.board, this.state.humanColor)) void this.requestAiMove();
  }

  /** Place the user's black stone, judge it, then wake White only if the game continues. */
  place(row, col) {
    if (this.disposed || this.pending !== null || this.phase !== 'idle') return false;
    const previous = this.state;
    if (previous.status !== 'playing' || !isValidPosition(row, col)) return false;
    const humanColor = previous.humanColor;
    const counts = countStones(previous.board);
    if (counts.black !== counts.white && counts.black !== counts.white + 1) return false;
    if (isAiTurn(previous.board, humanColor)) return false;
    const index = row * BOARD_SIZE + col;
    if (previous.board[index] !== EMPTY) return false;
    const board = previous.board.slice();
    const stone = colorAt(humanColor);
    const hadWinningMove = immediateWinningPoints(previous.board, stone).length > 0;
    board[index] = stone;
    const winLine = winningLineAt(board, index, stone);
    const status = winLine !== null ? 'won' : isBoardFull(board) ? 'draw' : 'playing';
    const missedWin = status === 'playing' && hadWinningMove;
    const teaseStreak = missedWin ? (previous.teaseStreak ?? 0) + 1 : 0;
    const teaseTotal = missedWin ? (previous.teaseTotal ?? 0) + 1 : (previous.teaseTotal ?? 0);
    const madeFour = missedWin && createsFour(board, index, stone);
    const fourTauntStreak = madeFour ? (previous.fourTauntStreak ?? 0) + 1 : 0;
    this.state = { board, status, winLine, lastMove: index, humanColor, teaseStreak, teaseTotal, fourTauntStreak };
    this.error = null;
    this.persist();
    this.publish();
    if (status === 'playing') void this.requestAiMove();
    return true;
  }

  async requestAiMove() {
    if (this.disposed || this.pending !== null) return;
    const token = this.state;
    if (token.status !== 'playing') return;
    if (!isAiTurn(token.board, token.humanColor)) return;
    const aiColor = aiColorFor(token.humanColor);
    const controller = new AbortController();
    const startedAt = Date.now();
    const requestId = `${startedAt.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.pending = controller;
    this.phase = 'thinking';
    this.error = null;
    this.thinkingText = '';
    this.thinkingElapsedMs = 0;
    this.publish();

    let polling = true;
    const poll = async () => {
      while (polling && !this.disposed && this.pending === controller && !controller.signal.aborted) {
        try {
          const reply = await this.connection.rpc.call(
            CHANNEL, PROGRESS_ENDPOINT, { requestId }, controller.signal,
          );
          if (this.disposed || this.state !== token || this.pending !== controller || controller.signal.aborted) break;
          if (reply?.ok && reply.value !== null && typeof reply.value === 'object') {
            const nextText = typeof reply.value.text === 'string' ? reply.value.text : '';
            const nextElapsed = typeof reply.value.elapsedMs === 'number' ? reply.value.elapsedMs : 0;
            if (nextText !== this.thinkingText || nextElapsed !== this.thinkingElapsedMs) {
              this.thinkingText = nextText;
              this.thinkingElapsedMs = nextElapsed;
              this.publish();
            }
          }
        } catch {
          if (controller.signal.aborted || this.disposed || this.pending !== controller) break;
        }
        await new Promise(resolve => setTimeout(resolve, PROGRESS_INTERVAL_MS));
      }
    };
    void poll();

    try {
      const result = await this.connection.rpc.call(CHANNEL, MOVE_ENDPOINT, {
        sessionId: this.sessionId,
        board: token.board.slice(),
        level: this.level,
        aiColor,
        teaseStreak: token.teaseStreak ?? 0,
        teaseTotal: token.teaseTotal ?? 0,
        fourTauntStreak: token.fourTauntStreak ?? 0,
        allowBook: this.bookEnabled,
        requestId,
      }, controller.signal);
      if (this.disposed || this.state !== token || controller.signal.aborted) return;
      if (result === null || typeof result !== 'object') {
        this.setError('gomoku/model-error', 'The move response was empty.');
        return;
      }
      if (!result.ok) {
        const code = typeof result.error?.code === 'string' ? result.error.code : 'gomoku/model-error';
        const detail = typeof result.error?.message === 'string' ? result.error.message : '';
        this.setError(code, detail);
        return;
      }
      const move = result.value;
      const row = move?.row;
      const col = move?.col;
      if (!isValidPosition(row, col)) {
        this.setError('gomoku/invalid-move', 'The model did not return an integer intersection in range.');
        return;
      }
      const index = row * BOARD_SIZE + col;
      if (token.board[index] !== EMPTY) {
        this.setError('gomoku/invalid-move', 'The model chose an occupied intersection.');
        return;
      }
      const board = token.board.slice();
      const aiStone = aiColor === 'black' ? BLACK : WHITE;
      board[index] = aiStone;
      const winLine = winningLineAt(board, index, aiStone);
      const status = winLine !== null ? 'lost' : isBoardFull(board) ? 'draw' : 'playing';
      this.thinkingElapsedMs = Math.max(0, Date.now() - startedAt);
      this.state = { ...token, board, status, winLine, lastMove: index };
      this.phase = 'idle';
      this.error = null;
      this.persist();
      this.publish();
    } catch (error) {
      if (this.disposed || this.state !== token || controller.signal.aborted) return;
      this.setError('gomoku/request-failed', error instanceof Error ? error.message : String(error));
    } finally {
      polling = false;
      if (this.pending === controller) this.pending = null;
    }
  }

  setError(code, detail) {
    this.phase = 'error';
    this.error = { code, detail: typeof detail === 'string' ? detail.slice(0, 500) : '' };
    this.publish();
  }

  /**
   * Invoked by the sidebar-right close hook before a tab is removed. An empty
   * fresh board closes directly; a real game asks the user whether to keep it.
   */
  interceptTabClose(tabId) {
    if (this.disposed) return true;
    if (this.approvedCloseTab === tabId) {
      this.approvedCloseTab = null;
      return true;
    }
    const counts = countStones(this.state.board);
    if (counts.black + counts.white === 0) return true;
    if (this.closePrompt?.tabId !== tabId) {
      this.closePrompt = { tabId };
      this.publish();
    }
    return false;
  }

  cancelTabClose() {
    if (this.closePrompt === null) return false;
    this.closePrompt = null;
    this.publish();
    return true;
  }

  /** Resolve the prompt and authorize exactly one subsequent close of this tab. */
  resolveTabClose(save) {
    const prompt = this.closePrompt;
    if (prompt === null) return null;
    if (this.pending !== null) {
      const pending = this.pending;
      this.pending = null;
      pending.abort();
    }
    this.closePrompt = null;
    this.approvedCloseTab = prompt.tabId;
    this.phase = 'idle';
    this.error = null;
    this.thinkingText = '';
    this.thinkingElapsedMs = 0;
    if (save) {
      this.persist();
    } else {
      this.state = freshState(this.state.humanColor);
      this.saveFailed = false;
      try {
        globalThis.localStorage.removeItem(storageKey(this.sessionId));
      } catch {
        this.saveFailed = true;
      }
    }
    this.publish();
    return prompt.tabId;
  }

  dispose() {
    if (this.disposed) return;
    this.stopBookHeartbeat();
    this.disposed = true;
    this.listeners.clear();
    const pending = this.pending;
    this.pending = null;
    if (pending !== null) pending.abort();
  }

}

/** Owns one store per session for the lifetime of this installed Client plugin. */
export function createGameHub(connection) {
  const stores = new Map();
  let disposed = false;
  return {
    get(sessionId) {
      let store = stores.get(sessionId);
      if (store === undefined) {
        if (disposed) throw new Error('gomoku: game hub is disposed');
        store = new GameStore(sessionId, connection);
        stores.set(sessionId, store);
      }
      return store;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const store of stores.values()) store.dispose();
      stores.clear();
    },
  };
}
