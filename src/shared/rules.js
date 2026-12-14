/** Pure Gomoku board rules shared by the game view and the Host request validator. */
export const BOARD_SIZE = 15;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

/** Row step and column step for each line direction. */
export const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** Create the board for a new game. */
export function createEmptyBoard() {
  return Array(CELL_COUNT).fill(EMPTY);
}

/** Whether a value is an array of cell values accepted by the game. */
export function isValidBoard(board) {
  if (!Array.isArray(board) || board.length !== CELL_COUNT) return false;
  for (let i = 0; i < board.length; i += 1) {
    const value = board[i];
    if (value !== EMPTY && value !== BLACK && value !== WHITE) return false;
  }
  return true;
}

/** Count black, white, and empty intersections. */
export function countStones(board) {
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

/** Whether an integer row and column identify an intersection. */
export function isValidPosition(row, col) {
  return Number.isInteger(row) && Number.isInteger(col)
    && row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

/** Return the contiguous same-color line through a newly played stone, if it reaches five. */
export function winningLineAt(board, index, player) {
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

/** Whether any run of five or more exists. Used to reject a move request after a finished game. */
export function hasAnyFive(board) {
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

/** Whether every intersection has a stone. */
export function isBoardFull(board) {
  for (const value of board) {
    if (value === EMPTY) return false;
  }
  return true;
}
