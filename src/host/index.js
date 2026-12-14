/**
 * Host half of Gomoku: an owner-only RPC that asks this session's selected model
 * for one White move. Game state belongs to the browser's session store.
 */
import { CHANNEL, MOVE_ENDPOINT } from '../shared/protocol.js';
import {
  BOARD_SIZE, CELL_COUNT, EMPTY,
  isValidBoard, countStones, hasAnyFive,
} from '../shared/rules.js';
import {
  chooseAiMove, readableFailure, isMoveLevel, MOVE_LEVELS, MOVE_PROFILES,
} from './ai.js';
import { consultRapfi, startRapfi, stopRapfi } from './rapfi.js';

export const inject = ['connection'];
export { MOVE_LEVELS, MOVE_PROFILES };

const PROGRESS_ENDPOINT = 'progress';

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } };
}

function validId(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length === 0 || value.length > 160) return null;
  return /^[A-Za-z0-9_.:-]+$/.test(value) ? value : null;
}

function validateRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected an object with sessionId and board.' };
  }
  const allowed = new Set(['sessionId', 'board', 'level', 'requestId', 'aiColor', 'teaseStreak', 'teaseTotal', 'fourTauntStreak', 'allowBook']);
  if (Object.keys(payload).some(key => !allowed.has(key))) {
    return { ok: false, message: 'Unexpected request field.' };
  }
  const { sessionId, board } = payload;
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 256) {
    return { ok: false, message: 'sessionId must be a non-empty string.' };
  }
  if (!isValidBoard(board)) {
    return { ok: false, message: `board must contain ${CELL_COUNT} values: 0 empty, 1 black, or 2 white.` };
  }
  const counts = countStones(board);
  // Keep the old client working: it always played White and sent no aiColor.
  const aiColor = payload.aiColor === undefined ? 'white' : payload.aiColor;
  if (aiColor !== 'white' && aiColor !== 'black') return { ok: false, message: 'aiColor must be white or black.' };
  if (aiColor === 'white' ? counts.black !== counts.white + 1 : counts.black !== counts.white) {
    return { ok: false, message: `It is not ${aiColor}'s turn on this board.` };
  }
  if (counts.empty === 0 || hasAnyFive(board)) {
    return { ok: false, message: 'This game is already over.' };
  }
  // Older clients may omit level or still send the removed "quick" id; use the new Fast level (steady profile).
  const level = payload.level === undefined || payload.level === 'quick' ? 'steady' : payload.level;
  if (!isMoveLevel(level)) return { ok: false, message: `level must be one of ${MOVE_LEVELS.join(', ')}.` };
  const requestId = validId(payload.requestId, `${sessionId}:current`);
  if (requestId === null) return { ok: false, message: 'requestId is invalid.' };
  const teaseStreak = Number.isInteger(payload.teaseStreak) && payload.teaseStreak >= 0 ? Math.min(payload.teaseStreak, 1000) : 0;
  const teaseTotal = Number.isInteger(payload.teaseTotal) && payload.teaseTotal >= 0 ? Math.min(payload.teaseTotal, 10000) : 0;
  const fourTauntStreak = Number.isInteger(payload.fourTauntStreak) && payload.fourTauntStreak >= 0 ? Math.min(payload.fourTauntStreak, 1000) : 0;
  return { ok: true, sessionId, board, level, requestId, aiColor, teaseStreak, teaseTotal, fourTauntStreak, allowBook: payload.allowBook === true };
}

function validateProgressRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false };
  if (Object.keys(payload).some(key => key !== 'requestId')) return { ok: false };
  const requestId = validId(payload.requestId, null);
  return requestId === null ? { ok: false } : { ok: true, requestId };
}

function routeFrom(value) {
  if (value === null || typeof value !== 'object') return undefined;
  if (typeof value.provider !== 'string' || value.provider.length === 0) return undefined;
  if (typeof value.model !== 'string' || value.model.length === 0) return undefined;
  return {
    provider: value.provider,
    model: value.model,
    ...(typeof value.reasoningEffort === 'string' && value.reasoningEffort.length > 0
      ? { reasoningEffort: value.reasoningEffort }
      : {}),
  };
}

/** Resolve the route of the conversation itself, falling back only to that session's last request or the deployment default. */
function currentRoute(ctx, sessionId) {
  let agent;
  try {
    agent = ctx.get('agents')?.get(sessionId);
  } catch {
    agent = undefined;
  }
  if (agent?.model !== undefined) {
    try {
      const route = routeFrom(agent.model.current());
      if (route !== undefined) return route;
    } catch {
      // A disposed or partially initialized agent falls through to durable/default selection.
    }
  }
  try {
    const session = ctx.get('sessions')?.get(sessionId);
    const route = routeFrom(session?.requestHeader?.()?.config);
    if (route !== undefined) return route;
  } catch {
    // No recorded request selection is available.
  }
  try {
    return routeFrom(ctx.get('agentDefaultModel')?.currentSelection());
  } catch {
    return undefined;
  }
}

/**
 * Register the plugin's authenticated RPC channel. Disposal aborts in-flight model
 * streams and removes only this package's channel.
 */
export function apply(ctx) {
  const lifetime = new AbortController();
  const active = new Map();
  const bookSessions = new Set();
  ctx.effect(() => () => {
    lifetime.abort();
    active.clear();
    bookSessions.clear();
    stopRapfi();
  }, 'gomoku: cancel in-flight model requests');

  ctx.connection.rpc.handle(CHANNEL, async (endpoint, payload, signal, peer) => {
    if (peer?.principal?.kind !== 'owner') {
      return failure('gomoku/forbidden', 'Gomoku requests require the owner connection.');
    }
    if (endpoint === PROGRESS_ENDPOINT) {
      const request = validateProgressRequest(payload);
      if (!request.ok) return failure('gomoku/invalid-request', 'Progress requests need only a requestId.');
      const item = active.get(request.requestId);
      if (item === undefined) {
        return { ok: true, value: { text: '', elapsedMs: 0, active: false } };
      }
      return {
        ok: true,
        value: { text: item.text, elapsedMs: Math.max(0, Date.now() - item.startedAt), active: true },
      };
    }
    if (endpoint === 'book') {
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
        return failure('gomoku/invalid-request', 'Book requests need sessionId and enabled.');
      }
      const { sessionId, enabled } = payload;
      if (typeof sessionId !== 'string' || sessionId.length === 0 || typeof enabled !== 'boolean') {
        return failure('gomoku/invalid-request', 'Book requests need sessionId and enabled.');
      }
      if (enabled) {
        bookSessions.add(sessionId);
        startRapfi();
      } else {
        bookSessions.delete(sessionId);
        if (bookSessions.size === 0) stopRapfi();
      }
      return { ok: true, value: { enabled: enabled, running: bookSessions.size > 0 } };
    }
    if (endpoint !== MOVE_ENDPOINT) {
      return failure('gomoku/forbidden', 'Unknown Gomoku endpoint.');
    }
    const request = validateRequest(payload);
    if (!request.ok) return failure('gomoku/invalid-request', request.message);

    let sessions;
    try {
      sessions = ctx.get('sessions');
    } catch {
      sessions = undefined;
    }
    if (sessions?.get !== undefined && sessions.get(request.sessionId) === undefined) {
      return failure('gomoku/session-unavailable', 'This conversation is no longer live.');
    }
    const llm = ctx.get('llm');
    if (llm === undefined) {
      return failure('gomoku/model-unavailable', 'No language-model service is available in this profile.');
    }
    const selection = currentRoute(ctx, request.sessionId);
    if (selection === undefined) {
      return failure('gomoku/model-unavailable', 'This session has no selected model available for White.');
    }
    const progress = { text: '', startedAt: Date.now() };
    active.set(request.requestId, progress);
    try {
      const combined = AbortSignal.any([signal, lifetime.signal]);
      let rapfiNote = '';
      if (request.allowBook) {
        try {
          startRapfi();
          rapfiNote = await consultRapfi(request.board, request.aiColor, 700);
        } catch {
          rapfiNote = '';
        }
      }
      const result = await chooseAiMove(llm, selection, request.board, combined, request.sessionId, {
        level: request.level,
        aiColor: request.aiColor,
        teaseStreak: request.teaseStreak,
        teaseTotal: request.teaseTotal,
        fourTauntStreak: request.fourTauntStreak,
        allowBook: request.allowBook,
        rapfiNote,
        onReasoning: text => {
          if (active.get(request.requestId) === progress) progress.text = text.slice(0, 200_000);
        },
      });
      if (!result.ok) return failure(result.code, result.message);
      if (!Number.isInteger(result.row) || !Number.isInteger(result.col)
        || result.row < 0 || result.row >= BOARD_SIZE || result.col < 0 || result.col >= BOARD_SIZE
        || request.board[result.row * BOARD_SIZE + result.col] !== EMPTY) {
        return failure('gomoku/invalid-move', 'The model did not return a legal empty intersection.');
      }
      // Only the stone is returned. The old orange inner-voice card and its extra
      // background model call have been removed; native DeepSeek thinking remains.
      return { ok: true, value: { row: result.row, col: result.col, note: [] } };
    } catch (error) {
      return failure('gomoku/model-error', readableFailure(error));
    } finally {
      if (active.get(request.requestId) === progress) active.delete(request.requestId);
    }
  });
}
