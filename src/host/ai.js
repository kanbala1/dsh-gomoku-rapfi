/** Ask the current session's model to choose one legal move. Only the board is sent. */
import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, isValidPosition, winningLineAt, countStones,
} from '../shared/rules.js';

/** Three selectable pure-model effort levels. Budgets are enforced by the Host, not just requested in prose. */
export const MOVE_PROFILES = {
  steady: { effort: 'low', maxTokens: 8192, timeBudgetMs: 20_000 },
  deep: { effort: 'high', maxTokens: 16384, timeBudgetMs: 35_000 },
  extreme: { effort: 'max', maxTokens: 65536, timeBudgetMs: null },
};
export const MOVE_LEVELS = Object.keys(MOVE_PROFILES);
const CONCLUSION_MAX_TOKENS = 512;
const CONCLUSION_TIMEOUT_MS = 8000;
const DRAFT_TAIL_LIMIT = 6000;
const ANSWER_BUFFER_LIMIT = 65536;

export function isMoveLevel(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MOVE_PROFILES, value);
}

export function colorValue(color) {
  return color === 'black' ? BLACK : WHITE;
}

export function oppositeColor(color) {
  return color === 'black' ? 'white' : 'black';
}

/** Pick the effort advertised by the model for the selected level. `cheap` is internal-only for forced conclusions. */
export function pickMoveEffort(model, level, preferred) {
  const ids = (model?.reasoning?.efforts ?? []).map(effort => effort.id);
  if (ids.length === 0) return undefined;
  const profile = level === 'cheap' ? 'off' : (MOVE_PROFILES[level]?.effort ?? MOVE_PROFILES.steady.effort);
  const preference = profile === 'off'
    ? ['off', 'minimal', 'low', 'medium', 'high', 'max']
    : profile === 'max'
      ? ['max', 'high', 'medium', 'low', 'minimal', 'off']
      : profile === 'high'
        ? ['high', 'max', 'medium', 'low', 'minimal', 'off']
        : ['low', 'minimal', 'medium', 'high', 'max', 'off'];
  for (const candidate of preference) {
    if (ids.includes(candidate)) return candidate;
  }
  if (typeof preferred === 'string' && ids.includes(preferred)) return preferred;
  return ids[0];
}

function symbol(color) {
  return color === 'black' ? 'X' : 'O';
}

function colorLabel(color) {
  return color === 'black' ? '黑棋' : '白棋';
}

/** System prompt for the main decision-only request. No note is written here. */
export function moveSystemPrompt(aiColor) {
  const ai = aiColor === 'black' ? 'black' : 'white';
  const human = oppositeColor(ai);
  return [
    `你是一位认真下五子棋的棋手，执${colorLabel(ai)}（${symbol(ai)}）；用户执${colorLabel(human)}（${symbol(human)}）。`,
    '棋盘上 X = 黑棋，O = 白棋，. = 空位。你会收到当前棋盘和所有合法空位的编号列表；你必须从列表里选择一个编号，编号不是棋盘坐标。',
    '五子棋规则：横、竖或斜线连续五子或以上获胜。下棋心法：①先查自己能否立即成五；②再查对手所有立即成五的胜点，必须全部封住；③进攻优先找一子同时形成两个威胁的点（双活三、冲四活三、四三），或用连续冲四逼对手应对（VCF）；④防守先处理对手的冲四、活三，尤其留意斜线和新出现的威胁，不要只顾自己摆棋；⑤落子前再查对手有无反四或反杀，避免被逆转。',
    '请用简体中文自然思考，严格控制在5句以内：只比较2到3个关键候选，有可靠落点就立刻停止思考并输出最终JSON。不要在思考中预写最终JSON，不要决定后再反复验证坐标、编号或措辞。',
    '注意区分：坐标 (行,列) 是棋盘位置；清单序号是合法空位列表前的编号，通常优先用序号回复 {"choice": 整数}。若你确定的是棋盘坐标但不想换算，也可直接回复 {"row": 行, "col": 列}，Host 会校验它是否为空位。',
    '最终只回复一个 JSON 对象，不要 markdown，不要解释、内心独白或其他文字：{"choice": 整数} 或 {"row": 行, "col": 列}。',
  ].join('\n');
}

/** Render the 15 by 15 position in a fixed-width, indexed grid for the model. */
export function describeBoard(board) {
  const header = `     ${Array.from({ length: BOARD_SIZE }, (_, col) => String(col).padStart(2, '0')).join(' ')}`;
  const rows = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    const cells = [];
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const value = board[row * BOARD_SIZE + col];
      cells.push(value === BLACK ? 'X' : value === WHITE ? 'O' : '.');
    }
    rows.push(`${String(row).padStart(2, '0')}:  ${cells.join('  ')}`);
  }
  return `${header}\n${rows.join('\n')}`;
}

/** All empty intersections in row-major order. A valid choice indexes this list, so it is always legal. */
export function emptyIntersections(board) {
  const moves = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row * BOARD_SIZE + col] === EMPTY) moves.push({ row, col });
    }
  }
  return moves;
}

/** Compact numbered list: every number shown maps to an actually empty point. */
export function describeLegalMoves(moves) {
  const entries = moves.map((move, choice) => `${choice}=(${move.row},${move.col})`);
  const lines = [];
  for (let index = 0; index < entries.length; index += 8) {
    lines.push(entries.slice(index, index + 8).join('   '));
  }
  return lines.join('\n');
}

/** The complete user message for one decision attempt. */
export function buildMovePrompt(board, correction = false, moves = emptyIntersections(board), aiColor = 'white') {
  const ai = aiColor === 'black' ? 'black' : 'white';
  const opening = ai === 'black' && moves.length === BOARD_SIZE * BOARD_SIZE ? '现在轮到你执黑走第一手，请从空棋盘自行选择开局落点。' : `现在轮到你执${colorLabel(ai)}落子。`;
  return [
    `X = 黑棋。O = 白棋。. = 空位。你执${colorLabel(ai)}（${symbol(ai)}），${opening}`,
    '棋盘（左侧是行号，上方是列号）：',
    describeBoard(board),
    `合法空位共 ${moves.length} 个。每一项是 编号=(行,列)：`,
    describeLegalMoves(moves),
    correction
      ? `请直接从上面的编号列表里选一个，只回复 {"choice": 列表中的编号}，不要解释、内心独白或其他文字。`
      : '请从上面的编号列表里选出你最好的一手。只回复 {"choice": 列表中的编号}，不要输出其他文字。',
  ].join('\n\n');
}

/** Prompt used when the thinking budget ran out or the first reply was unusable. */
export function buildConclusionPrompt(board, moves, aiColor, draft) {
  const tail = typeof draft === 'string' ? draft.trim().slice(-DRAFT_TAIL_LIMIT) : '';
  return [
    buildMovePrompt(board, true, moves, aiColor),
    tail === ''
      ? '思考预算已到，停止继续分析。现在立即从上面的合法编号里选一个。只回复 {"choice": 编号}。'
      : `思考预算已到，停止继续分析。下面是你刚才的推理草稿（可能被截断）：\n${tail}\n\n现在立即凭已有判断从上面的合法编号里选一个。只回复 {"choice": 编号}，不要再解释或输出其他文字。`,
  ].join('\n\n');
}

const LINE_DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function contiguousRun(board, row, col, player, dr, dc) {
  let length = 1;
  let openEnds = 0;
  for (const sign of [-1, 1]) {
    let r = row + sign * dr;
    let c = col + sign * dc;
    while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === player) {
      length += 1;
      r += sign * dr;
      c += sign * dc;
    }
    if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === EMPTY) openEnds += 1;
  }
  return { length, openEnds };
}

/** All empty points where `player` would immediately make five or more. */
export function immediateWinningPoints(board, player) {
  const points = [];
  const work = board.slice();
  for (let index = 0; index < work.length; index += 1) {
    if (work[index] !== EMPTY) continue;
    work[index] = player;
    if (winningLineAt(work, index, player) !== null) {
      points.push({ row: Math.floor(index / BOARD_SIZE), col: index % BOARD_SIZE });
    }
    work[index] = EMPTY;
  }
  return points;
}

/**
 * Objective rule facts for commentary only (never used to choose a move).
 * Detects immediate wins, contiguous fours/threes, and whether opponent
 * immediate winning points remain after the chosen move.
 */
export function analyzeMoveFacts(board, move, aiColor) {
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const index = move.row * BOARD_SIZE + move.col;
  const after = board.slice();
  after[index] = ai;
  const winningNow = winningLineAt(after, index, ai) !== null;
  const runs = LINE_DIRECTIONS.map(([dr, dc]) => contiguousRun(after, move.row, move.col, ai, dr, dc));
  const fours = runs.filter(run => run.length === 4);
  const openFours = fours.filter(run => run.openEnds === 2);
  const openThrees = runs.filter(run => run.length === 3 && run.openEnds === 2);
  const before = board.slice();
  before[index] = opponent;
  const blocksFive = winningLineAt(before, index, opponent) !== null;
  const opponentWinsBefore = immediateWinningPoints(board, opponent);
  const opponentWinsAfter = winningNow ? [] : immediateWinningPoints(after, opponent);
  const forcedWin = !winningNow && opponentWinsAfter.length === 0 && (openFours.length > 0 || fours.length >= 2);
  return {
    winningNow,
    openFour: openFours.length > 0 && !winningNow,
    forcedWin,
    fours: fours.length,
    openThrees: openThrees.length,
    blocksFive,
    opponentWinsBefore,
    opponentWinsAfter,
  };
}

/** Objective "opponent could have won and skipped" pattern; inference of teasing, not mind-reading. */
export function teasingObservation(streak, fourStreak = 0) {
  if (!Number.isInteger(streak) || streak <= 0) return '';
  if (streak === 1) return '对手刚才已经有立即成五的胜点，却没有取胜而下了别的棋。可能是一时没看见，也可能是在让你。';
  const fours = fourStreak >= 2 ? `，而且连续 ${fourStreak} 手在拥有胜点时做了四子而不是成五` : '';
  return `对手已经连续 ${streak} 手拥有立即成五的胜点却都故意不取胜${fours}。这很可能不是在失误，而是在逗你、让你。你可以有点被小看的不服气、惊讶或哭笑不得，但仍要认真下好当前这一手。`;
}

function cleanCoord(point) {
  return `(${point.row},${point.col})`;
}

/**
 * Lightweight built-in opening/tactics book (local, zero API cost). It only
 * returns reference facts/candidate points; DeepSeek still makes the choice.
 */
export function consultBook(board, aiColor) {
  const moves = emptyIntersections(board);
  if (moves.length === 0) return '';
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const ownWins = immediateWinningPoints(board, ai);
  if (ownWins.length > 0) {
    return `棋谱核对：你现在就能立即成五的胜点有 ${ownWins.slice(0, 4).map(cleanCoord).join('、')}。能直接赢就立刻成五。`;
  }
  const oppWins = immediateWinningPoints(board, opponent);
  if (oppWins.length > 0) {
    const suffix = oppWins.length > 1 ? `对手有 ${oppWins.length} 个立即成五的胜点，你已无法一手全部封住；仍要选最能争取反击的一手。` : '必须封住这个点。';
    return `棋谱核对：对手的立即成五胜点：${oppWins.slice(0, 4).map(cleanCoord).join('、')}。${suffix}`;
  }
  const stones = countStones(board);
  const total = stones.black + stones.white;
  if (total === 0) return '开局棋谱：空棋盘优先占天元 (7,7) 或紧邻中心，先占中央要点。';
  const occupied = [];
  for (let i = 0; i < board.length; i += 1) if (board[i] !== EMPTY) occupied.push(i);
  const candidates = [];
  for (const move of moves) {
    let near = false;
    for (const i of occupied) {
      if (Math.max(Math.abs(move.row - Math.floor(i / BOARD_SIZE)), Math.abs(move.col - (i % BOARD_SIZE))) <= 2) { near = true; break; }
    }
    if (!near) continue;
    const facts = analyzeMoveFacts(board, move, aiColor);
    const threatIfOpponent = analyzeMoveFacts(board, move, opponent === BLACK ? 'black' : 'white');
    if (facts.opponentWinsAfter.length > 0) continue;
    let score = 0;
    const tags = [];
    if (facts.forcedWin) { score += 500; tags.push(facts.openFour ? '形成活四，下一手必胜' : '形成双四，下一手必胜'); }
    else if (facts.fours > 0) { score += 160; tags.push('形成冲四，逼对手应一手'); }
    else if (facts.openThrees >= 2) { score += 130; tags.push('形成双活三'); }
    else if (facts.openThrees === 1) { score += 55; tags.push('形成活三'); }
    if (threatIfOpponent.forcedWin) { score += 260; tags.push('抢先占住对手的活四/双四要点'); }
    else if (threatIfOpponent.fours > 0) { score += 100; tags.push('限制对手的冲四'); }
    else if (threatIfOpponent.openThrees > 0) { score += 40; tags.push('限制对手的活三'); }
    const distance = Math.abs(move.row - 7) + Math.abs(move.col - 7);
    score += Math.max(0, 14 - distance);
    if (tags.length > 0 || total <= 4) candidates.push({ move, score, tags });
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, 3);
  if (top.length === 0) return '';
  return `本地棋谱要点（仅供参考）：\n${top.map((item, index) => `- 参考点 ${index + 1}：${cleanCoord(item.move)}${item.tags.length ? `，${item.tags.join('；')}` : '，靠近中心或已有棋子，稳步发展'}`).join('\n')}`;
}

/**
 * Host-side axis scan. Gives the model already-existing four-lines and
 * immediate winning points first, so it does not enumerate empty rows before
 * checking urgent threats. This is read-only rule analysis, not move selection.
 */
export function buildThreatRadar(board, aiColor) {
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const moveNumbers = new Map(emptyIntersections(board).map((item, i) => [`${item.row},${item.col}`, i]));
  const numbered = point => {
    const n = moveNumbers.get(`${point.row},${point.col}`);
    return `${cleanCoord(point)}${n === undefined ? '' : `（清单序号 ${n}）`}`;
  };
  const fmt = list => list.length === 0 ? '无' : list.slice(0, 6).map(numbered).join('、');
  const lines = [
    '【坐标轴速查（Host 按行、列、两条斜线预扫；请先看这里）】',
    '坐标轴：行 r 自上而下 0～14，列 c 自左向右 0～14，点位写(r,c)。注意区分：括号里的 (r,c) 是棋盘坐标；“清单序号”才是合法空位列表里的编号（输出 {"choice":序号} 时用这个）。',
    `你（${colorLabel(ai)}）现在立即成五的胜点：${fmt(immediateWinningPoints(board, ai))}。`,
    `对手（${colorLabel(opponent)}）现在立即成五的胜点：${fmt(immediateWinningPoints(board, opponent))}。`,
  ];
  const directions = [[0, 1, '横线'], [1, 0, '竖线'], [1, 1, '斜线↘'], [1, -1, '斜线↙']];
  const fours = [];
  for (const [value, who] of [[ai, '你'], [opponent, '对手']]) {
    for (const [dr, dc, dirName] of directions) {
      for (let row = 0; row < BOARD_SIZE; row += 1) {
        for (let col = 0; col < BOARD_SIZE; col += 1) {
          if (board[row * BOARD_SIZE + col] !== value) continue;
          const pr = row - dr; const pc = col - dc;
          if (pr >= 0 && pr < BOARD_SIZE && pc >= 0 && pc < BOARD_SIZE && board[pr * BOARD_SIZE + pc] === value) continue;
          let count = 0;
          let r = row; let c = col;
          while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === value) {
            count += 1; r += dr; c += dc;
          }
          if (count < 4) continue;
          const ends = [];
          if (pr >= 0 && pr < BOARD_SIZE && pc >= 0 && pc < BOARD_SIZE && board[pr * BOARD_SIZE + pc] === EMPTY) ends.push(numbered({ row: pr, col: pc }));
          if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === EMPTY) ends.push(numbered({ row: r, col: c }));
          const kind = count >= 5 ? '已成五' : ends.length === 2 ? '活四' : ends.length === 1 ? '冲四' : '两端被堵的四';
          fours.push(`${who}：${dirName} ${cleanCoord({ row, col })}→(${row + dr * (count - 1)},${col + dc * (count - 1)})，连续${count}子，${kind}${ends.length ? `，空端点 ${ends.join('、')}` : ''}`);
        }
      }
    }
  }
  if (fours.length > 0) lines.push('盘面上已经连续成四的线路（先判断能否成五、必须封哪一端、能否反冲四）：', ...fours.map(line => `- ${line}`));
  else lines.push('盘面上目前没有连续四子的线路。');
  lines.push('分析顺序：先处理上面的立即胜点与已有四连；没有四连时再查活三、双威胁和其他路线。不要把空行、空列和无关路线逐条平均分析。');
  return lines.join('\n');
}

/** Extract top-level brace-balanced objects from model text. */
function braceObjects(text) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (char === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return objects;
}

function integerValue(value) {
  if (Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) return Number(value);
  return null;
}

/**
 * Parse a legal choice number from model text. A bare integer is accepted too;
 * callers still require 0 <= choice < number of legal moves.
 */
export function parseChoice(text, count) {
  if (typeof text !== 'string' || !Number.isInteger(count) || count <= 0) return null;
  const objects = braceObjects(text);
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    let value;
    try {
      value = JSON.parse(objects[index]);
    } catch {
      continue;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const key of ['choice', 'choiceNumber', 'index', 'move', 'number']) {
      const choice = integerValue(value[key]);
      if (choice !== null && choice >= 0 && choice < count) return choice;
    }
  }
  const bare = text.trim().replace(/^```(?:\w+)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (/^\d+$/.test(bare)) {
    const choice = Number(bare);
    if (choice < count) return choice;
  }
  return null;
}

/**
 * Parse a direct coordinate reply as a fallback for models that ignore the
 * numbered format. The caller still checks that the point is actually empty.
 */
export function parseMove(text) {
  if (typeof text !== 'string') return null;
  for (const candidate of braceObjects(text)) {
    let value;
    try {
      value = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) continue;
    const row = integerValue(value.row);
    const col = integerValue(value.col);
    if (row !== null && col !== null && isValidPosition(row, col)) return { row, col };
  }
  return null;
}

/** Keep provider failures useful to the UI without echoing an unbounded error. */
export function readableFailure(error) {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : String(error ?? 'Unknown error');
  const compact = raw.replace(/\s+/g, ' ').trim();
  return (compact || 'Unknown model error').slice(0, 400);
}

/** Collect answer text from either deltas or complete blocks, preferring the complete block. */
export function answerFromChunks(chunks) {
  const deltas = new Map();
  const blocks = new Map();
  let finish;
  for (const chunk of chunks) {
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
      const index = typeof chunk.index === 'number' ? chunk.index : 0;
      const next = (deltas.get(index) ?? '') + chunk.text;
      deltas.set(index, next.slice(0, ANSWER_BUFFER_LIMIT));
    } else if (chunk?.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') {
      const index = typeof chunk.index === 'number' ? chunk.index : 0;
      blocks.set(index, chunk.block.text.slice(0, ANSWER_BUFFER_LIMIT));
    } else if (chunk?.type === 'finish') {
      finish = chunk.reason;
    }
  }
  const indexes = new Set([...deltas.keys(), ...blocks.keys()]);
  const text = [...indexes]
    .sort((left, right) => left - right)
    .map(index => blocks.get(index) ?? deltas.get(index) ?? '')
    .join('\n');
  return { text, finish };
}

function legalMoveFromText(text, moves, board) {
  const choice = parseChoice(text, moves.length);
  let move = choice === null ? null : moves[choice];
  if (move === null) {
    const direct = parseMove(text);
    if (direct !== null && board[direct.row * BOARD_SIZE + direct.col] === EMPTY) move = direct;
  }
  return move;
}

/**
 * Run one model attempt under a real wall-clock budget. The attempt has its
 * own AbortController so a budget timeout can be distinguished from the user's
 * cancellation and handled by the forced-conclusion step.
 */
async function runAttempt(llm, selection, board, aiColor, moves, request, signal) {
  const controller = new AbortController();
  let budgetHit = false;
  let timer = null;
  let reasoningText = '';
  const forwardAbort = () => controller.abort();
  if (signal.aborted) return { cancelled: true };
  signal.addEventListener('abort', forwardAbort, { once: true });
  if (request.limitMs !== null) {
    timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        budgetHit = true;
        controller.abort();
      }
    }, Math.max(0, request.limitMs));
  }
  try {
    const prepared = await llm.prepareCall({
      provider: selection.provider,
      model: selection.model,
    }, controller.signal, (controls, model) => {
      const reasoningEffort = pickMoveEffort(model, request.effortLevel, selection.reasoningEffort);
      return {
        ...controls,
        maxTokens: request.maxTokens,
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
      };
    });
    const chunks = [];
    if (request.onReasoning !== null) request.onReasoning('');
    for await (const chunk of prepared.stream({
      ...prepared.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: request.prompt }] }],
      system: request.system,
      sessionId: request.sessionId,
      signal: controller.signal,
    })) {
      chunks.push(chunk);
      if (chunk?.type === 'reasoning-delta' && typeof chunk.text === 'string') {
        reasoningText += chunk.text;
        if (request.onReasoning !== null) request.onReasoning(reasoningText);
      } else if (reasoningText === '' && chunk?.type === 'block-end' && chunk.block?.type === 'reasoning' && typeof chunk.block.text === 'string') {
        reasoningText = chunk.block.text;
        if (request.onReasoning !== null) request.onReasoning(reasoningText);
      }
    }
    if (signal.aborted) return { cancelled: true };
    if (budgetHit) return { budgetHit: true, reasoningText };
    const { text, finish } = answerFromChunks(chunks);
    return { text, finish, reasoningText, budgetHit: false };
  } catch (error) {
    if (signal.aborted) return { cancelled: true };
    if (budgetHit) return { budgetHit: true, reasoningText };
    return { error: readableFailure(error), reasoningText, budgetHit: false };
  } finally {
    if (timer !== null) clearTimeout(timer);
    signal.removeEventListener('abort', forwardAbort);
  }
}

/**
 * Request one move from the selected model. The main request only chooses a
 * legal numbered point. For steady/deep a real Host budget stops long
 * reasoning and forces a fast conclusion; extreme (max) has no time cutoff.
 */
export async function chooseAiMove(llm, selection, board, signal, sessionId, options = {}) {
  const level = isMoveLevel(options.level) ? options.level : 'steady';
  const aiColor = options.aiColor === 'black' ? 'black' : 'white';
  const onReasoning = typeof options.onReasoning === 'function' ? options.onReasoning : null;
  const profile = MOVE_PROFILES[level];
  const moves = emptyIntersections(board);
  const system = moveSystemPrompt(aiColor);
  const observation = teasingObservation(options.teaseStreak, options.fourTauntStreak ?? 0);
  const observationBlock = observation === '' ? '' : `\n\n对手行为观察：${observation}`;
  const rapfiNote = typeof options.rapfiNote === 'string' ? options.rapfiNote.trim() : '';
  let rapfiReadable = rapfiNote;
  if (rapfiNote !== '') {
    const coord = /\((\d+),(\d+)\)/.exec(rapfiNote);
    if (coord !== null) {
      const row = Number(coord[1]);
      const col = Number(coord[2]);
      const choice = moves.findIndex(item => item.row === row && item.col === col);
      if (choice >= 0) {
        rapfiReadable = `Rapfi 引擎推荐棋盘坐标 (${row},${col})。注意：(${row},${col}) 是行列坐标，不是清单序号；它在本轮合法空位清单里的序号是 ${choice}。两者是同一个落点。若要采用引擎推荐，直接回复 {"choice":${choice}}，不用自己数空格。它只是参考资料，最终仍由你 DeepSeek 决定并与自己的判断核对。`;
      }
    }
  }
  const bookNote = options.allowBook === true ? (rapfiNote !== '' ? rapfiReadable : consultBook(board, aiColor)) : '';
  const bookBlock = bookNote === '' ? '' : `\n\n【允许AI翻棋谱${rapfiNote !== '' ? '（Rapfi 引擎）' : ''}】\n${bookNote}\n请结合自己的判断核验；最终落点由你 DeepSeek 决定。`;
  const radarBlock = `\n\n${buildThreatRadar(board, aiColor)}`;
  if (signal.aborted) {
    return { ok: false, code: 'gomoku/cancelled', message: 'The AI request was cancelled or timed out.' };
  }

  const primary = await runAttempt(llm, selection, board, aiColor, moves, {
    effortLevel: level,
    maxTokens: profile.maxTokens,
    limitMs: profile.timeBudgetMs,
    prompt: buildMovePrompt(board, false, moves, aiColor) + radarBlock + observationBlock + bookBlock,
    system,
    sessionId,
    onReasoning,
  }, signal);
  if (primary.cancelled) {
    return { ok: false, code: 'gomoku/cancelled', message: 'The AI request was cancelled or timed out.' };
  }
  if (primary.error !== undefined) {
    return { ok: false, code: 'gomoku/model-error', message: primary.error };
  }
  let move = null;
  let reasoningText = typeof primary.reasoningText === 'string' ? primary.reasoningText : '';
  let budgetUsed = primary.budgetHit === true;
  if (!primary.budgetHit && primary.finish !== undefined && primary.finish.kind !== 'error' && primary.finish.kind !== 'aborted') {
    move = legalMoveFromText(primary.text ?? '', moves, board);
  }

  if (move === null) {
    // Budget exhausted (time or max-tokens) or an unusable first reply: stop
    // analyzing and ask the same model to commit immediately, with no new CoT.
    const conclusion = await runAttempt(llm, selection, board, aiColor, moves, {
      effortLevel: 'cheap',
      maxTokens: CONCLUSION_MAX_TOKENS,
      limitMs: CONCLUSION_TIMEOUT_MS,
      prompt: buildConclusionPrompt(board, moves, aiColor, reasoningText) + radarBlock + observationBlock + bookBlock,
      system,
      sessionId,
      onReasoning: null,
    }, signal);
    if (conclusion.cancelled) {
      return { ok: false, code: 'gomoku/cancelled', message: 'The AI request was cancelled or timed out.' };
    }
    if (conclusion.error !== undefined) {
      return { ok: false, code: 'gomoku/model-error', message: conclusion.error };
    }
    if (conclusion.finish === undefined) {
      return { ok: false, code: 'gomoku/model-error', message: 'The model stream ended without a result.' };
    }
    if (conclusion.finish.kind === 'error' || conclusion.finish.kind === 'aborted' || conclusion.budgetHit) {
      return { ok: false, code: 'gomoku/cancelled', message: 'The model did not finish within its thinking budget.' };
    }
    move = legalMoveFromText(conclusion.text ?? '', moves, board);
    budgetUsed = true;
  }
  if (move === null) {
    return { ok: false, code: 'gomoku/invalid-move', message: 'The model did not choose a valid legal move. Please retry.' };
  }

  return { ok: true, row: move.row, col: move.col, budgetUsed, reasoningText: budgetUsed ? '' : reasoningText };
}
