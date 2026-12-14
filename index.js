// .tmp/release/dsh-gomoku-rapfi/src/shared/protocol.js
var CHANNEL = "/gomoku-e6f9a8ea-267b-46e7-a095-b67eb5a16f02";
var MOVE_ENDPOINT = "move";

// .tmp/release/dsh-gomoku-rapfi/src/shared/rules.js
var BOARD_SIZE = 15;
var CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
var EMPTY = 0;
var BLACK = 1;
var WHITE = 2;
var DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];
function isValidBoard(board) {
  if (!Array.isArray(board) || board.length !== CELL_COUNT) return false;
  for (let i = 0; i < board.length; i += 1) {
    const value = board[i];
    if (value !== EMPTY && value !== BLACK && value !== WHITE) return false;
  }
  return true;
}
function countStones(board) {
  let black = 0;
  let white = 0;
  let empty = 0;
  for (const value of board) {
    if (value === BLACK) black += 1;
    else if (value === WHITE) white += 1;
    else empty += 1;
  }
  return { black, white, empty };
}
function isValidPosition(row, col) {
  return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}
function winningLineAt(board, index, player) {
  if (!Number.isInteger(index) || index < 0 || index >= CELL_COUNT) return null;
  if (player !== BLACK && player !== WHITE) return null;
  if (board[index] !== player) return null;
  const row = Math.floor(index / BOARD_SIZE);
  const col = index % BOARD_SIZE;
  for (const [dr, dc] of DIRECTIONS) {
    const cells = [index];
    for (let step = 1; ; step += 1) {
      const r = row - dr * step;
      const c = col - dc * step;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) break;
      const at = r * BOARD_SIZE + c;
      if (board[at] !== player) break;
      cells.unshift(at);
    }
    for (let step = 1; ; step += 1) {
      const r = row + dr * step;
      const c = col + dc * step;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) break;
      const at = r * BOARD_SIZE + c;
      if (board[at] !== player) break;
      cells.push(at);
    }
    if (cells.length >= 5) return cells;
  }
  return null;
}
function hasAnyFive(board) {
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const player = board[row * BOARD_SIZE + col];
      if (player === EMPTY) continue;
      for (const [dr, dc] of DIRECTIONS) {
        const endRow = row + dr * 4;
        const endCol = col + dc * 4;
        if (endRow < 0 || endRow >= BOARD_SIZE || endCol < 0 || endCol >= BOARD_SIZE) continue;
        let complete = true;
        for (let step = 1; step < 5; step += 1) {
          if (board[(row + dr * step) * BOARD_SIZE + col + dc * step] !== player) {
            complete = false;
            break;
          }
        }
        if (complete) return true;
      }
    }
  }
  return false;
}

// .tmp/release/dsh-gomoku-rapfi/src/host/ai.js
var MOVE_PROFILES = {
  steady: { effort: "low", maxTokens: 8192, timeBudgetMs: 2e4 },
  deep: { effort: "high", maxTokens: 16384, timeBudgetMs: 35e3 },
  extreme: { effort: "max", maxTokens: 65536, timeBudgetMs: null }
};
var MOVE_LEVELS = Object.keys(MOVE_PROFILES);
var CONCLUSION_MAX_TOKENS = 512;
var CONCLUSION_TIMEOUT_MS = 8e3;
var DRAFT_TAIL_LIMIT = 6e3;
var ANSWER_BUFFER_LIMIT = 65536;
function isMoveLevel(value) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MOVE_PROFILES, value);
}
function colorValue(color) {
  return color === "black" ? BLACK : WHITE;
}
function oppositeColor(color) {
  return color === "black" ? "white" : "black";
}
function pickMoveEffort(model, level, preferred) {
  const ids = (model?.reasoning?.efforts ?? []).map((effort) => effort.id);
  if (ids.length === 0) return void 0;
  const profile = level === "cheap" ? "off" : MOVE_PROFILES[level]?.effort ?? MOVE_PROFILES.steady.effort;
  const preference = profile === "off" ? ["off", "minimal", "low", "medium", "high", "max"] : profile === "max" ? ["max", "high", "medium", "low", "minimal", "off"] : profile === "high" ? ["high", "max", "medium", "low", "minimal", "off"] : ["low", "minimal", "medium", "high", "max", "off"];
  for (const candidate of preference) {
    if (ids.includes(candidate)) return candidate;
  }
  if (typeof preferred === "string" && ids.includes(preferred)) return preferred;
  return ids[0];
}
function symbol(color) {
  return color === "black" ? "X" : "O";
}
function colorLabel(color) {
  return color === "black" ? "黑棋" : "白棋";
}
function moveSystemPrompt(aiColor) {
  const ai = aiColor === "black" ? "black" : "white";
  const human = oppositeColor(ai);
  return [
    `你是一位认真下五子棋的棋手，执${colorLabel(ai)}（${symbol(ai)}）；用户执${colorLabel(human)}（${symbol(human)}）。`,
    "棋盘上 X = 黑棋，O = 白棋，. = 空位。你会收到当前棋盘和所有合法空位的编号列表；你必须从列表里选择一个编号，编号不是棋盘坐标。",
    "五子棋规则：横、竖或斜线连续五子或以上获胜。下棋心法：①先查自己能否立即成五；②再查对手所有立即成五的胜点，必须全部封住；③进攻优先找一子同时形成两个威胁的点（双活三、冲四活三、四三），或用连续冲四逼对手应对（VCF）；④防守先处理对手的冲四、活三，尤其留意斜线和新出现的威胁，不要只顾自己摆棋；⑤落子前再查对手有无反四或反杀，避免被逆转。",
    "请用简体中文自然思考，严格控制在5句以内：只比较2到3个关键候选，有可靠落点就立刻停止思考并输出最终JSON。不要在思考中预写最终JSON，不要决定后再反复验证坐标、编号或措辞。",
    '注意区分：坐标 (行,列) 是棋盘位置；清单序号是合法空位列表前的编号，通常优先用序号回复 {"choice": 整数}。若你确定的是棋盘坐标但不想换算，也可直接回复 {"row": 行, "col": 列}，Host 会校验它是否为空位。',
    '最终只回复一个 JSON 对象，不要 markdown，不要解释、内心独白或其他文字：{"choice": 整数} 或 {"row": 行, "col": 列}。'
  ].join("\n");
}
function describeBoard(board) {
  const header = `     ${Array.from({ length: BOARD_SIZE }, (_, col) => String(col).padStart(2, "0")).join(" ")}`;
  const rows = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    const cells = [];
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const value = board[row * BOARD_SIZE + col];
      cells.push(value === BLACK ? "X" : value === WHITE ? "O" : ".");
    }
    rows.push(`${String(row).padStart(2, "0")}:  ${cells.join("  ")}`);
  }
  return `${header}
${rows.join("\n")}`;
}
function emptyIntersections(board) {
  const moves = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row * BOARD_SIZE + col] === EMPTY) moves.push({ row, col });
    }
  }
  return moves;
}
function describeLegalMoves(moves) {
  const entries = moves.map((move, choice) => `${choice}=(${move.row},${move.col})`);
  const lines = [];
  for (let index = 0; index < entries.length; index += 8) {
    lines.push(entries.slice(index, index + 8).join("   "));
  }
  return lines.join("\n");
}
function buildMovePrompt(board, correction = false, moves = emptyIntersections(board), aiColor = "white") {
  const ai = aiColor === "black" ? "black" : "white";
  const opening = ai === "black" && moves.length === BOARD_SIZE * BOARD_SIZE ? "现在轮到你执黑走第一手，请从空棋盘自行选择开局落点。" : `现在轮到你执${colorLabel(ai)}落子。`;
  return [
    `X = 黑棋。O = 白棋。. = 空位。你执${colorLabel(ai)}（${symbol(ai)}），${opening}`,
    "棋盘（左侧是行号，上方是列号）：",
    describeBoard(board),
    `合法空位共 ${moves.length} 个。每一项是 编号=(行,列)：`,
    describeLegalMoves(moves),
    correction ? `请直接从上面的编号列表里选一个，只回复 {"choice": 列表中的编号}，不要解释、内心独白或其他文字。` : '请从上面的编号列表里选出你最好的一手。只回复 {"choice": 列表中的编号}，不要输出其他文字。'
  ].join("\n\n");
}
function buildConclusionPrompt(board, moves, aiColor, draft) {
  const tail = typeof draft === "string" ? draft.trim().slice(-DRAFT_TAIL_LIMIT) : "";
  return [
    buildMovePrompt(board, true, moves, aiColor),
    tail === "" ? '思考预算已到，停止继续分析。现在立即从上面的合法编号里选一个。只回复 {"choice": 编号}。' : `思考预算已到，停止继续分析。下面是你刚才的推理草稿（可能被截断）：
${tail}

现在立即凭已有判断从上面的合法编号里选一个。只回复 {"choice": 编号}，不要再解释或输出其他文字。`
  ].join("\n\n");
}
var LINE_DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];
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
function immediateWinningPoints(board, player) {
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
function analyzeMoveFacts(board, move, aiColor) {
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const index = move.row * BOARD_SIZE + move.col;
  const after = board.slice();
  after[index] = ai;
  const winningNow = winningLineAt(after, index, ai) !== null;
  const runs = LINE_DIRECTIONS.map(([dr, dc]) => contiguousRun(after, move.row, move.col, ai, dr, dc));
  const fours = runs.filter((run) => run.length === 4);
  const openFours = fours.filter((run) => run.openEnds === 2);
  const openThrees = runs.filter((run) => run.length === 3 && run.openEnds === 2);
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
    opponentWinsAfter
  };
}
function teasingObservation(streak, fourStreak = 0) {
  if (!Number.isInteger(streak) || streak <= 0) return "";
  if (streak === 1) return "对手刚才已经有立即成五的胜点，却没有取胜而下了别的棋。可能是一时没看见，也可能是在让你。";
  const fours = fourStreak >= 2 ? `，而且连续 ${fourStreak} 手在拥有胜点时做了四子而不是成五` : "";
  return `对手已经连续 ${streak} 手拥有立即成五的胜点却都故意不取胜${fours}。这很可能不是在失误，而是在逗你、让你。你可以有点被小看的不服气、惊讶或哭笑不得，但仍要认真下好当前这一手。`;
}
function cleanCoord(point) {
  return `(${point.row},${point.col})`;
}
function consultBook(board, aiColor) {
  const moves = emptyIntersections(board);
  if (moves.length === 0) return "";
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const ownWins = immediateWinningPoints(board, ai);
  if (ownWins.length > 0) {
    return `棋谱核对：你现在就能立即成五的胜点有 ${ownWins.slice(0, 4).map(cleanCoord).join("、")}。能直接赢就立刻成五。`;
  }
  const oppWins = immediateWinningPoints(board, opponent);
  if (oppWins.length > 0) {
    const suffix = oppWins.length > 1 ? `对手有 ${oppWins.length} 个立即成五的胜点，你已无法一手全部封住；仍要选最能争取反击的一手。` : "必须封住这个点。";
    return `棋谱核对：对手的立即成五胜点：${oppWins.slice(0, 4).map(cleanCoord).join("、")}。${suffix}`;
  }
  const stones = countStones(board);
  const total = stones.black + stones.white;
  if (total === 0) return "开局棋谱：空棋盘优先占天元 (7,7) 或紧邻中心，先占中央要点。";
  const occupied = [];
  for (let i = 0; i < board.length; i += 1) if (board[i] !== EMPTY) occupied.push(i);
  const candidates = [];
  for (const move of moves) {
    let near = false;
    for (const i of occupied) {
      if (Math.max(Math.abs(move.row - Math.floor(i / BOARD_SIZE)), Math.abs(move.col - i % BOARD_SIZE)) <= 2) {
        near = true;
        break;
      }
    }
    if (!near) continue;
    const facts = analyzeMoveFacts(board, move, aiColor);
    const threatIfOpponent = analyzeMoveFacts(board, move, opponent === BLACK ? "black" : "white");
    if (facts.opponentWinsAfter.length > 0) continue;
    let score = 0;
    const tags = [];
    if (facts.forcedWin) {
      score += 500;
      tags.push(facts.openFour ? "形成活四，下一手必胜" : "形成双四，下一手必胜");
    } else if (facts.fours > 0) {
      score += 160;
      tags.push("形成冲四，逼对手应一手");
    } else if (facts.openThrees >= 2) {
      score += 130;
      tags.push("形成双活三");
    } else if (facts.openThrees === 1) {
      score += 55;
      tags.push("形成活三");
    }
    if (threatIfOpponent.forcedWin) {
      score += 260;
      tags.push("抢先占住对手的活四/双四要点");
    } else if (threatIfOpponent.fours > 0) {
      score += 100;
      tags.push("限制对手的冲四");
    } else if (threatIfOpponent.openThrees > 0) {
      score += 40;
      tags.push("限制对手的活三");
    }
    const distance = Math.abs(move.row - 7) + Math.abs(move.col - 7);
    score += Math.max(0, 14 - distance);
    if (tags.length > 0 || total <= 4) candidates.push({ move, score, tags });
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, 3);
  if (top.length === 0) return "";
  return `本地棋谱要点（仅供参考）：
${top.map((item, index) => `- 参考点 ${index + 1}：${cleanCoord(item.move)}${item.tags.length ? `，${item.tags.join("；")}` : "，靠近中心或已有棋子，稳步发展"}`).join("\n")}`;
}
function buildThreatRadar(board, aiColor) {
  const ai = colorValue(aiColor);
  const opponent = ai === BLACK ? WHITE : BLACK;
  const moveNumbers = new Map(emptyIntersections(board).map((item, i) => [`${item.row},${item.col}`, i]));
  const numbered = (point) => {
    const n = moveNumbers.get(`${point.row},${point.col}`);
    return `${cleanCoord(point)}${n === void 0 ? "" : `（清单序号 ${n}）`}`;
  };
  const fmt = (list) => list.length === 0 ? "无" : list.slice(0, 6).map(numbered).join("、");
  const lines = [
    "【坐标轴速查（Host 按行、列、两条斜线预扫；请先看这里）】",
    '坐标轴：行 r 自上而下 0～14，列 c 自左向右 0～14，点位写(r,c)。注意区分：括号里的 (r,c) 是棋盘坐标；“清单序号”才是合法空位列表里的编号（输出 {"choice":序号} 时用这个）。',
    `你（${colorLabel(ai)}）现在立即成五的胜点：${fmt(immediateWinningPoints(board, ai))}。`,
    `对手（${colorLabel(opponent)}）现在立即成五的胜点：${fmt(immediateWinningPoints(board, opponent))}。`
  ];
  const directions = [[0, 1, "横线"], [1, 0, "竖线"], [1, 1, "斜线↘"], [1, -1, "斜线↙"]];
  const fours = [];
  for (const [value, who] of [[ai, "你"], [opponent, "对手"]]) {
    for (const [dr, dc, dirName] of directions) {
      for (let row = 0; row < BOARD_SIZE; row += 1) {
        for (let col = 0; col < BOARD_SIZE; col += 1) {
          if (board[row * BOARD_SIZE + col] !== value) continue;
          const pr = row - dr;
          const pc = col - dc;
          if (pr >= 0 && pr < BOARD_SIZE && pc >= 0 && pc < BOARD_SIZE && board[pr * BOARD_SIZE + pc] === value) continue;
          let count = 0;
          let r = row;
          let c = col;
          while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === value) {
            count += 1;
            r += dr;
            c += dc;
          }
          if (count < 4) continue;
          const ends = [];
          if (pr >= 0 && pr < BOARD_SIZE && pc >= 0 && pc < BOARD_SIZE && board[pr * BOARD_SIZE + pc] === EMPTY) ends.push(numbered({ row: pr, col: pc }));
          if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r * BOARD_SIZE + c] === EMPTY) ends.push(numbered({ row: r, col: c }));
          const kind = count >= 5 ? "已成五" : ends.length === 2 ? "活四" : ends.length === 1 ? "冲四" : "两端被堵的四";
          fours.push(`${who}：${dirName} ${cleanCoord({ row, col })}→(${row + dr * (count - 1)},${col + dc * (count - 1)})，连续${count}子，${kind}${ends.length ? `，空端点 ${ends.join("、")}` : ""}`);
        }
      }
    }
  }
  if (fours.length > 0) lines.push("盘面上已经连续成四的线路（先判断能否成五、必须封哪一端、能否反冲四）：", ...fours.map((line) => `- ${line}`));
  else lines.push("盘面上目前没有连续四子的线路。");
  lines.push("分析顺序：先处理上面的立即胜点与已有四连；没有四连时再查活三、双威胁和其他路线。不要把空行、空列和无关路线逐条平均分析。");
  return lines.join("\n");
}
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
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (char === "}" && depth > 0) {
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
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
  return null;
}
function parseChoice(text, count) {
  if (typeof text !== "string" || !Number.isInteger(count) || count <= 0) return null;
  const objects = braceObjects(text);
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    let value;
    try {
      value = JSON.parse(objects[index]);
    } catch {
      continue;
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) continue;
    for (const key of ["choice", "choiceNumber", "index", "move", "number"]) {
      const choice = integerValue(value[key]);
      if (choice !== null && choice >= 0 && choice < count) return choice;
    }
  }
  const bare = text.trim().replace(/^```(?:\w+)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (/^\d+$/.test(bare)) {
    const choice = Number(bare);
    if (choice < count) return choice;
  }
  return null;
}
function parseMove(text) {
  if (typeof text !== "string") return null;
  for (const candidate of braceObjects(text)) {
    let value;
    try {
      value = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) continue;
    const row = integerValue(value.row);
    const col = integerValue(value.col);
    if (row !== null && col !== null && isValidPosition(row, col)) return { row, col };
  }
  return null;
}
function readableFailure(error) {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : String(error ?? "Unknown error");
  const compact = raw.replace(/\s+/g, " ").trim();
  return (compact || "Unknown model error").slice(0, 400);
}
function answerFromChunks(chunks) {
  const deltas = /* @__PURE__ */ new Map();
  const blocks = /* @__PURE__ */ new Map();
  let finish;
  for (const chunk of chunks) {
    if (chunk?.type === "text-delta" && typeof chunk.text === "string") {
      const index = typeof chunk.index === "number" ? chunk.index : 0;
      const next = (deltas.get(index) ?? "") + chunk.text;
      deltas.set(index, next.slice(0, ANSWER_BUFFER_LIMIT));
    } else if (chunk?.type === "block-end" && chunk.block?.type === "text" && typeof chunk.block.text === "string") {
      const index = typeof chunk.index === "number" ? chunk.index : 0;
      blocks.set(index, chunk.block.text.slice(0, ANSWER_BUFFER_LIMIT));
    } else if (chunk?.type === "finish") {
      finish = chunk.reason;
    }
  }
  const indexes = /* @__PURE__ */ new Set([...deltas.keys(), ...blocks.keys()]);
  const text = [...indexes].sort((left, right) => left - right).map((index) => blocks.get(index) ?? deltas.get(index) ?? "").join("\n");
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
async function runAttempt(llm, selection, board, aiColor, moves, request, signal) {
  const controller = new AbortController();
  let budgetHit = false;
  let timer = null;
  let reasoningText = "";
  const forwardAbort = () => controller.abort();
  if (signal.aborted) return { cancelled: true };
  signal.addEventListener("abort", forwardAbort, { once: true });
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
      model: selection.model
    }, controller.signal, (controls, model) => {
      const reasoningEffort = pickMoveEffort(model, request.effortLevel, selection.reasoningEffort);
      return {
        ...controls,
        maxTokens: request.maxTokens,
        ...reasoningEffort === void 0 ? {} : { reasoningEffort }
      };
    });
    const chunks = [];
    if (request.onReasoning !== null) request.onReasoning("");
    for await (const chunk of prepared.stream({
      ...prepared.config,
      messages: [{ role: "user", content: [{ type: "text", text: request.prompt }] }],
      system: request.system,
      sessionId: request.sessionId,
      signal: controller.signal
    })) {
      chunks.push(chunk);
      if (chunk?.type === "reasoning-delta" && typeof chunk.text === "string") {
        reasoningText += chunk.text;
        if (request.onReasoning !== null) request.onReasoning(reasoningText);
      } else if (reasoningText === "" && chunk?.type === "block-end" && chunk.block?.type === "reasoning" && typeof chunk.block.text === "string") {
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
    signal.removeEventListener("abort", forwardAbort);
  }
}
async function chooseAiMove(llm, selection, board, signal, sessionId, options = {}) {
  const level = isMoveLevel(options.level) ? options.level : "steady";
  const aiColor = options.aiColor === "black" ? "black" : "white";
  const onReasoning = typeof options.onReasoning === "function" ? options.onReasoning : null;
  const profile = MOVE_PROFILES[level];
  const moves = emptyIntersections(board);
  const system = moveSystemPrompt(aiColor);
  const observation = teasingObservation(options.teaseStreak, options.fourTauntStreak ?? 0);
  const observationBlock = observation === "" ? "" : `

对手行为观察：${observation}`;
  const rapfiNote = typeof options.rapfiNote === "string" ? options.rapfiNote.trim() : "";
  let rapfiReadable = rapfiNote;
  if (rapfiNote !== "") {
    const coord = /\((\d+),(\d+)\)/.exec(rapfiNote);
    if (coord !== null) {
      const row = Number(coord[1]);
      const col = Number(coord[2]);
      const choice = moves.findIndex((item) => item.row === row && item.col === col);
      if (choice >= 0) {
        rapfiReadable = `Rapfi 引擎推荐棋盘坐标 (${row},${col})。注意：(${row},${col}) 是行列坐标，不是清单序号；它在本轮合法空位清单里的序号是 ${choice}。两者是同一个落点。若要采用引擎推荐，直接回复 {"choice":${choice}}，不用自己数空格。它只是参考资料，最终仍由你 DeepSeek 决定并与自己的判断核对。`;
      }
    }
  }
  const bookNote = options.allowBook === true ? rapfiNote !== "" ? rapfiReadable : consultBook(board, aiColor) : "";
  const bookBlock = bookNote === "" ? "" : `

【允许AI翻棋谱${rapfiNote !== "" ? "（Rapfi 引擎）" : ""}】
${bookNote}
请结合自己的判断核验；最终落点由你 DeepSeek 决定。`;
  const radarBlock = `

${buildThreatRadar(board, aiColor)}`;
  if (signal.aborted) {
    return { ok: false, code: "gomoku/cancelled", message: "The AI request was cancelled or timed out." };
  }
  const primary = await runAttempt(llm, selection, board, aiColor, moves, {
    effortLevel: level,
    maxTokens: profile.maxTokens,
    limitMs: profile.timeBudgetMs,
    prompt: buildMovePrompt(board, false, moves, aiColor) + radarBlock + observationBlock + bookBlock,
    system,
    sessionId,
    onReasoning
  }, signal);
  if (primary.cancelled) {
    return { ok: false, code: "gomoku/cancelled", message: "The AI request was cancelled or timed out." };
  }
  if (primary.error !== void 0) {
    return { ok: false, code: "gomoku/model-error", message: primary.error };
  }
  let move = null;
  let reasoningText = typeof primary.reasoningText === "string" ? primary.reasoningText : "";
  let budgetUsed = primary.budgetHit === true;
  if (!primary.budgetHit && primary.finish !== void 0 && primary.finish.kind !== "error" && primary.finish.kind !== "aborted") {
    move = legalMoveFromText(primary.text ?? "", moves, board);
  }
  if (move === null) {
    const conclusion = await runAttempt(llm, selection, board, aiColor, moves, {
      effortLevel: "cheap",
      maxTokens: CONCLUSION_MAX_TOKENS,
      limitMs: CONCLUSION_TIMEOUT_MS,
      prompt: buildConclusionPrompt(board, moves, aiColor, reasoningText) + radarBlock + observationBlock + bookBlock,
      system,
      sessionId,
      onReasoning: null
    }, signal);
    if (conclusion.cancelled) {
      return { ok: false, code: "gomoku/cancelled", message: "The AI request was cancelled or timed out." };
    }
    if (conclusion.error !== void 0) {
      return { ok: false, code: "gomoku/model-error", message: conclusion.error };
    }
    if (conclusion.finish === void 0) {
      return { ok: false, code: "gomoku/model-error", message: "The model stream ended without a result." };
    }
    if (conclusion.finish.kind === "error" || conclusion.finish.kind === "aborted" || conclusion.budgetHit) {
      return { ok: false, code: "gomoku/cancelled", message: "The model did not finish within its thinking budget." };
    }
    move = legalMoveFromText(conclusion.text ?? "", moves, board);
    budgetUsed = true;
  }
  if (move === null) {
    return { ok: false, code: "gomoku/invalid-move", message: "The model did not choose a valid legal move. Please retry." };
  }
  return { ok: true, row: move.row, col: move.col, budgetUsed, reasoningText: budgetUsed ? "" : reasoningText };
}

// .tmp/release/dsh-gomoku-rapfi/src/host/rapfi.js
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
var HOST_DIR = path.dirname(fileURLToPath(import.meta.url));
var ENGINE_DIR = existsSync(path.join(HOST_DIR, "engine")) ? path.join(HOST_DIR, "engine") : path.resolve(HOST_DIR, "..", "..", "engine");
var ENGINE_EXE = path.join(ENGINE_DIR, "pbrain-rapfi-windows-sse.exe");
var ENGINE_ENV = Object.fromEntries(
  ["SystemRoot", "WINDIR", "TEMP", "TMP"].map((key) => [key, process.env[key]]).filter(([, value]) => typeof value === "string" && value.length > 0)
);
var child = null;
var pending = null;
var stdoutBuffer = "";
var queue = Promise.resolve();
var active = false;
function finishPending(text) {
  const current = pending;
  if (current === null) return;
  pending = null;
  if (current.timer !== null) clearTimeout(current.timer);
  current.resolve(text);
}
function ensureEngine() {
  if (process.platform !== "win32" || !existsSync(ENGINE_EXE)) return null;
  if (child !== null && child.exitCode === null && !child.killed) return child;
  stdoutBuffer = "";
  const proc = spawn(ENGINE_EXE, [], { cwd: ENGINE_DIR, env: ENGINE_ENV, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  proc._rapfiStarted = false;
  child = proc;
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (data) => {
    if (child !== proc) return;
    stdoutBuffer += data;
    let at;
    while ((at = stdoutBuffer.indexOf("\n")) >= 0) {
      const line = stdoutBuffer.slice(0, at).trim();
      stdoutBuffer = stdoutBuffer.slice(at + 1);
      const match = /^(\d{1,2}),(\d{1,2})$/.exec(line);
      if (!match || pending === null) continue;
      const row = Number(match[1]);
      const col = Number(match[2]);
      const request = pending;
      if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE && request.board[row * BOARD_SIZE + col] === EMPTY) {
        finishPending(`Rapfi 在本地计算后推荐参考点 (${row},${col})。这是你查阅的引擎棋谱参考，最终落点仍由你 DeepSeek 决定并与自己的判断核对。`);
      }
    }
  });
  const onGone = () => {
    if (child !== proc) return;
    child = null;
    finishPending("");
  };
  proc.on("error", onGone);
  proc.on("exit", onGone);
  proc.stdin.on("error", onGone);
  return proc;
}
function startRapfi() {
  active = true;
  try {
    return ensureEngine() !== null;
  } catch {
    return false;
  }
}
function stopRapfi() {
  active = false;
  const proc = child;
  child = null;
  finishPending("");
  if (proc !== null) {
    try {
      proc.stdin.write("END\r\n");
    } catch {
    }
    try {
      proc.stdin.end();
    } catch {
    }
    try {
      proc.kill();
    } catch {
    }
  }
}
function runOnce(board, aiColor, timeMs) {
  return new Promise((resolve) => {
    if (!active) {
      resolve("");
      return;
    }
    let proc;
    try {
      proc = ensureEngine();
    } catch {
      proc = null;
    }
    if (proc === null) {
      resolve("");
      return;
    }
    const token = {
      board,
      resolve,
      timer: null
    };
    pending = token;
    token.timer = setTimeout(() => {
      if (pending === token) finishPending("");
      try {
        proc.kill();
      } catch {
      }
    }, timeMs + 6500);
    try {
      const aiValue = aiColor === "black" ? BLACK : WHITE;
      const stones = [];
      for (let i = 0; i < board.length; i += 1) {
        if (board[i] !== EMPTY) stones.push(`${Math.floor(i / BOARD_SIZE)},${i % BOARD_SIZE},${board[i] === aiValue ? 1 : 2}`);
      }
      const ask = stones.length === 0 && aiColor === "black" ? ["BEGIN"] : ["BOARD", ...stones, "DONE"];
      const commands = [
        proc._rapfiStarted ? "RESTART" : `START ${BOARD_SIZE}`,
        "INFO rule 0",
        "INFO thread_num 1",
        `INFO timeout_turn ${timeMs}`,
        "INFO timeout_match 30000",
        ...ask
      ];
      proc._rapfiStarted = true;
      proc.stdin.write(commands.join("\r\n") + "\r\n");
    } catch {
      finishPending("");
    }
  });
}
function consultRapfi(board, aiColor, timeMs = 700) {
  const task = () => runOnce(board, aiColor, timeMs).catch(() => "");
  queue = queue.then(task, task);
  return queue;
}

// .tmp/release/dsh-gomoku-rapfi/src/host/index.js
var inject = ["connection"];
var PROGRESS_ENDPOINT = "progress";
function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } };
}
function validId(value, fallback) {
  if (value === void 0) return fallback;
  if (typeof value !== "string" || value.length === 0 || value.length > 160) return null;
  return /^[A-Za-z0-9_.:-]+$/.test(value) ? value : null;
}
function validateRequest(payload) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, message: "Expected an object with sessionId and board." };
  }
  const allowed = /* @__PURE__ */ new Set(["sessionId", "board", "level", "requestId", "aiColor", "teaseStreak", "teaseTotal", "fourTauntStreak", "allowBook"]);
  if (Object.keys(payload).some((key) => !allowed.has(key))) {
    return { ok: false, message: "Unexpected request field." };
  }
  const { sessionId, board } = payload;
  if (typeof sessionId !== "string" || sessionId.length === 0 || sessionId.length > 256) {
    return { ok: false, message: "sessionId must be a non-empty string." };
  }
  if (!isValidBoard(board)) {
    return { ok: false, message: `board must contain ${CELL_COUNT} values: 0 empty, 1 black, or 2 white.` };
  }
  const counts = countStones(board);
  const aiColor = payload.aiColor === void 0 ? "white" : payload.aiColor;
  if (aiColor !== "white" && aiColor !== "black") return { ok: false, message: "aiColor must be white or black." };
  if (aiColor === "white" ? counts.black !== counts.white + 1 : counts.black !== counts.white) {
    return { ok: false, message: `It is not ${aiColor}'s turn on this board.` };
  }
  if (counts.empty === 0 || hasAnyFive(board)) {
    return { ok: false, message: "This game is already over." };
  }
  const level = payload.level === void 0 || payload.level === "quick" ? "steady" : payload.level;
  if (!isMoveLevel(level)) return { ok: false, message: `level must be one of ${MOVE_LEVELS.join(", ")}.` };
  const requestId = validId(payload.requestId, `${sessionId}:current`);
  if (requestId === null) return { ok: false, message: "requestId is invalid." };
  const teaseStreak = Number.isInteger(payload.teaseStreak) && payload.teaseStreak >= 0 ? Math.min(payload.teaseStreak, 1e3) : 0;
  const teaseTotal = Number.isInteger(payload.teaseTotal) && payload.teaseTotal >= 0 ? Math.min(payload.teaseTotal, 1e4) : 0;
  const fourTauntStreak = Number.isInteger(payload.fourTauntStreak) && payload.fourTauntStreak >= 0 ? Math.min(payload.fourTauntStreak, 1e3) : 0;
  return { ok: true, sessionId, board, level, requestId, aiColor, teaseStreak, teaseTotal, fourTauntStreak, allowBook: payload.allowBook === true };
}
function validateProgressRequest(payload) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return { ok: false };
  if (Object.keys(payload).some((key) => key !== "requestId")) return { ok: false };
  const requestId = validId(payload.requestId, null);
  return requestId === null ? { ok: false } : { ok: true, requestId };
}
function routeFrom(value) {
  if (value === null || typeof value !== "object") return void 0;
  if (typeof value.provider !== "string" || value.provider.length === 0) return void 0;
  if (typeof value.model !== "string" || value.model.length === 0) return void 0;
  return {
    provider: value.provider,
    model: value.model,
    ...typeof value.reasoningEffort === "string" && value.reasoningEffort.length > 0 ? { reasoningEffort: value.reasoningEffort } : {}
  };
}
function currentRoute(ctx, sessionId) {
  let agent;
  try {
    agent = ctx.get("agents")?.get(sessionId);
  } catch {
    agent = void 0;
  }
  if (agent?.model !== void 0) {
    try {
      const route = routeFrom(agent.model.current());
      if (route !== void 0) return route;
    } catch {
    }
  }
  try {
    const session = ctx.get("sessions")?.get(sessionId);
    const route = routeFrom(session?.requestHeader?.()?.config);
    if (route !== void 0) return route;
  } catch {
  }
  try {
    return routeFrom(ctx.get("agentDefaultModel")?.currentSelection());
  } catch {
    return void 0;
  }
}
function apply(ctx) {
  const lifetime = new AbortController();
  const active2 = /* @__PURE__ */ new Map();
  const bookSessions = /* @__PURE__ */ new Set();
  ctx.effect(() => () => {
    lifetime.abort();
    active2.clear();
    bookSessions.clear();
    stopRapfi();
  }, "gomoku: cancel in-flight model requests");
  ctx.connection.rpc.handle(CHANNEL, async (endpoint, payload, signal, peer) => {
    if (peer?.principal?.kind !== "owner") {
      return failure("gomoku/forbidden", "Gomoku requests require the owner connection.");
    }
    if (endpoint === PROGRESS_ENDPOINT) {
      const request2 = validateProgressRequest(payload);
      if (!request2.ok) return failure("gomoku/invalid-request", "Progress requests need only a requestId.");
      const item = active2.get(request2.requestId);
      if (item === void 0) {
        return { ok: true, value: { text: "", elapsedMs: 0, active: false } };
      }
      return {
        ok: true,
        value: { text: item.text, elapsedMs: Math.max(0, Date.now() - item.startedAt), active: true }
      };
    }
    if (endpoint === "book") {
      if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
        return failure("gomoku/invalid-request", "Book requests need sessionId and enabled.");
      }
      const { sessionId, enabled } = payload;
      if (typeof sessionId !== "string" || sessionId.length === 0 || typeof enabled !== "boolean") {
        return failure("gomoku/invalid-request", "Book requests need sessionId and enabled.");
      }
      if (enabled) {
        bookSessions.add(sessionId);
        startRapfi();
      } else {
        bookSessions.delete(sessionId);
        if (bookSessions.size === 0) stopRapfi();
      }
      return { ok: true, value: { enabled, running: bookSessions.size > 0 } };
    }
    if (endpoint !== MOVE_ENDPOINT) {
      return failure("gomoku/forbidden", "Unknown Gomoku endpoint.");
    }
    const request = validateRequest(payload);
    if (!request.ok) return failure("gomoku/invalid-request", request.message);
    let sessions;
    try {
      sessions = ctx.get("sessions");
    } catch {
      sessions = void 0;
    }
    if (sessions?.get !== void 0 && sessions.get(request.sessionId) === void 0) {
      return failure("gomoku/session-unavailable", "This conversation is no longer live.");
    }
    const llm = ctx.get("llm");
    if (llm === void 0) {
      return failure("gomoku/model-unavailable", "No language-model service is available in this profile.");
    }
    const selection = currentRoute(ctx, request.sessionId);
    if (selection === void 0) {
      return failure("gomoku/model-unavailable", "This session has no selected model available for White.");
    }
    const progress = { text: "", startedAt: Date.now() };
    active2.set(request.requestId, progress);
    try {
      const combined = AbortSignal.any([signal, lifetime.signal]);
      let rapfiNote = "";
      if (request.allowBook) {
        try {
          startRapfi();
          rapfiNote = await consultRapfi(request.board, request.aiColor, 700);
        } catch {
          rapfiNote = "";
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
        onReasoning: (text) => {
          if (active2.get(request.requestId) === progress) progress.text = text.slice(0, 2e5);
        }
      });
      if (!result.ok) return failure(result.code, result.message);
      if (!Number.isInteger(result.row) || !Number.isInteger(result.col) || result.row < 0 || result.row >= BOARD_SIZE || result.col < 0 || result.col >= BOARD_SIZE || request.board[result.row * BOARD_SIZE + result.col] !== EMPTY) {
        return failure("gomoku/invalid-move", "The model did not return a legal empty intersection.");
      }
      return { ok: true, value: { row: result.row, col: result.col, note: [] } };
    } catch (error) {
      return failure("gomoku/model-error", readableFailure(error));
    } finally {
      if (active2.get(request.requestId) === progress) active2.delete(request.requestId);
    }
  });
}
export {
  MOVE_LEVELS,
  MOVE_PROFILES,
  apply,
  inject
};
