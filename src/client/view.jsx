/** React views rendered inside the right-sidebar's tab and title seats. */
import {
  BOARD_SIZE, CELL_COUNT, EMPTY, BLACK, WHITE,
  countStones,
} from '../shared/rules.js';
import { CSS } from './styles.js';
import tokBurnMeme from './tok-burn.png';
import shibaNormal from './shiba-normal.png';
import shibaDeep from './shiba-deep.png';

const { useEffect, useId, useRef, useState, useSyncExternalStore } = React;
const CENTER_INDEX = Math.floor(CELL_COUNT / 2);
const GRID_COORDS = Array.from({ length: BOARD_SIZE }, (_, index) => 16 + index * 32);
const STAR_POINTS = [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]];
const LEVELS = ['steady', 'deep', 'extreme'];
const LEVEL_MEMES = { steady: shibaNormal, deep: shibaDeep, extreme: tokBurnMeme };
const COLORS = ['black', 'white'];

function coordinate(index) {
  return {
    x: GRID_COORDS[index % BOARD_SIZE],
    y: GRID_COORDS[Math.floor(index / BOARD_SIZE)],
  };
}

function firstEmptyFrom(board, start) {
  for (let offset = 0; offset < CELL_COUNT; offset += 1) {
    const index = (start + offset) % CELL_COUNT;
    if (board[index] === EMPTY) return index;
  }
  return null;
}

function errorKey(code) {
  switch (code) {
    case 'gomoku/model-unavailable': return 'error.modelUnavailable';
    case 'gomoku/model-error': return 'error.modelError';
    case 'gomoku/invalid-move': return 'error.invalidMove';
    case 'gomoku/session-unavailable': return 'error.sessionUnavailable';
    case 'gomoku/cancelled': return 'error.cancelled';
    case 'gomoku/stopped': return 'error.stopped';
    case 'gomoku/request-failed': return 'error.connection';
    case 'gomoku/invalid-request':
    case 'gomoku/game-over':
    case 'gomoku/not-ai-turn':
    case 'gomoku/forbidden': return 'error.invalidState';
    default: return 'error.generic';
  }
}

function statusFor(snapshot, counts, t) {
  if (snapshot.phase === 'error') {
    return {
      tone: 'error',
      title: t(errorKey(snapshot.error?.code)),
      detail: snapshot.error?.detail || '',
    };
  }
  if (snapshot.state.status === 'won') {
    return { tone: 'won', title: t('status.youWin'), detail: t('status.youWinDetail') };
  }
  if (snapshot.state.status === 'lost') {
    return { tone: 'lost', title: t('status.aiWin'), detail: t('status.aiWinDetail') };
  }
  if (snapshot.state.status === 'draw') {
    return { tone: 'draw', title: t('status.draw'), detail: t('status.drawDetail') };
  }
  if (snapshot.phase === 'thinking' || counts.black === counts.white + 1) {
    return {
      tone: 'thinking',
      title: t('status.thinking'),
      detail: t('status.thinkingDetail'),
      busy: true,
    };
  }
  return { tone: 'your', title: t('status.yourTurn'), detail: t('status.yourTurnDetail') };
}

export function GomokuGlyph({ size = 18, className }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flex: 'none' }}
    >
      <path
        d="M3.2 6.8h13.6M3.2 10h13.6M3.2 13.2h13.6M6.8 3.2v13.6M10 3.2v13.6M13.2 3.2v13.6"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.65"
      />
      <circle cx="6.8" cy="13.2" r="2.75" fill="currentColor" />
      <circle cx="13.2" cy="6.8" r="2.55" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

export function GomokuTitle({ t }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
      <GomokuGlyph size={15} />
      <span>{t('tab.title')}</span>
    </span>
  );
}

function RefreshIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      <path d="M13.1 6.1A5.5 5.5 0 1 0 13.4 9.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M13.25 2.8v3.45H9.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatusGlyph({ tone }) {
  if (tone === 'thinking') return <span className="dsh-gomoku-spinner" aria-hidden="true" />;
  if (tone === 'won') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
        <circle cx="10" cy="10" r="7.4" stroke="currentColor" strokeWidth="1.6" />
        <path d="m6.4 10.1 2.35 2.35 4.85-4.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (tone === 'error' || tone === 'lost') {
    if (tone === 'lost') {
      return <span className="dsh-gomoku-stone-chip is-white" style={{ width: 18, height: 18 }} aria-hidden="true" />;
    }
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
        <circle cx="10" cy="10" r="7.4" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 5.8v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="10" cy="13.65" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (tone === 'draw') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
        <circle cx="10" cy="10" r="7.4" stroke="currentColor" strokeWidth="1.6" />
        <path d="M6.5 10h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  return <span className="dsh-gomoku-stone-chip is-black" style={{ width: 18, height: 18 }} aria-hidden="true" />;
}

/**
 * The complete playable board. A snapshot store keeps all mounted copies of this
 * session's tab in sync; every interaction is a direct user gesture.
 */
export function GomokuBoard({ game, t, closeTab }) {
  const snapshot = useSyncExternalStore(game.subscribe, game.getSnapshot, game.getSnapshot);
  const [cursor, setCursor] = useState(CENTER_INDEX);
  const [thoughtOpen, setThoughtOpen] = useState(snapshot.phase === 'thinking');
  const boardRef = useRef(null);
  const thoughtRef = useRef(null);
  const gradientPrefix = `dsh-gomoku-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useEffect(() => {
    game.start();
  }, [game]);

  useEffect(() => {
    setThoughtOpen(snapshot.phase === 'thinking');
  }, [snapshot.phase]);

  useEffect(() => {
    if (snapshot.phase === 'thinking' && thoughtOpen && thoughtRef.current !== null) {
      thoughtRef.current.scrollTop = thoughtRef.current.scrollHeight;
    }
  }, [snapshot.phase, snapshot.thinkingText, thoughtOpen]);

  const { board, status, winLine, lastMove, humanColor } = snapshot.state;
  const closePrompt = snapshot.closePrompt;
  const aiColor = humanColor === 'white' ? 'black' : 'white';
  const counts = countStones(board);
  const yourTurn = status === 'playing' && (aiColor === 'black' ? counts.black === counts.white + 1 : counts.black === counts.white);
  const aiTurn = status === 'playing' && (aiColor === 'black' ? counts.black === counts.white : counts.black === counts.white + 1);
  const canPlay = yourTurn && snapshot.phase === 'idle';
  const canChooseColor = snapshot.phase !== 'thinking' && (status !== 'playing' || counts.black + counts.white === 0);
  const activeCursor = canPlay && board[cursor] === EMPTY ? cursor : firstEmptyFrom(board, cursor);
  const view = statusFor(snapshot, counts, t);
  const showThought = snapshot.phase === 'thinking' || snapshot.thinkingText !== '';
  const thoughtTime = (snapshot.thinkingElapsedMs / 1000).toFixed(1);
  const winCells = new Set(winLine ?? []);
  const retryable = snapshot.phase === 'error' && aiTurn
    && snapshot.error?.code !== 'gomoku/invalid-request'
    && snapshot.error?.code !== 'gomoku/game-over'
    && snapshot.error?.code !== 'gomoku/forbidden';

  function moveFocus(row, col, dr, dc) {
    let r = row;
    let c = col;
    for (let step = 0; step < CELL_COUNT; step += 1) {
      r = (r + dr + BOARD_SIZE) % BOARD_SIZE;
      c = (c + dc + BOARD_SIZE) % BOARD_SIZE;
      const targetIndex = r * BOARD_SIZE + c;
      if (board[targetIndex] !== EMPTY) continue;
      setCursor(targetIndex);
      const target = boardRef.current?.querySelector(`[data-cell="${targetIndex}"]`);
      if (target instanceof HTMLElement) target.focus();
      return;
    }
  }

  function onCellKeyDown(event, row, col) {
    if (!canPlay) return;
    let dr = 0;
    let dc = 0;
    if (event.key === 'ArrowUp') dr = -1;
    else if (event.key === 'ArrowDown') dr = 1;
    else if (event.key === 'ArrowLeft') dc = -1;
    else if (event.key === 'ArrowRight') dc = 1;
    else return;
    event.preventDefault();
    moveFocus(row, col, dr, dc);
  }

  const finishClose = save => {
    const tabId = game.resolveTabClose(save);
    if (tabId !== null) closeTab(tabId);
  };

  return (
    <section className="dsh-gomoku" aria-label={t('tab.title')}>
      <style>{CSS}</style>
      <div className="dsh-gomoku-inner">
        <header className="dsh-gomoku-header">
          <div className="dsh-gomoku-titles">
            <h2 className="dsh-gomoku-title">{t('tab.title')}</h2>
            <p className="dsh-gomoku-subtitle">{t(`header.subtitle.${humanColor}`)}</p>
          </div>
          <button type="button" className="dsh-gomoku-new" onClick={game.newGame}>
            <RefreshIcon />
            <span>{t('action.newGame')}</span>
          </button>
        </header>

        <div className="dsh-gomoku-levels" role="group" aria-label={t('level.label')}>
          <span className="dsh-gomoku-levels-label">{t('level.label')}</span>
          <div className="dsh-gomoku-levels-options">
            {LEVELS.map(level => (
              <button
                key={level}
                type="button"
                className={`dsh-gomoku-level${snapshot.level === level ? ' is-active' : ''}`}
                aria-pressed={snapshot.level === level}
                disabled={snapshot.phase === 'thinking'}
                title={snapshot.phase === 'thinking' ? t('level.locked') : t(`level.${level}Hint`)}
                onClick={() => game.setLevel(level)}
              >
                {t(`level.${level}`)}
                <img className="dsh-gomoku-level-meme" src={LEVEL_MEMES[level]} alt="" aria-hidden="true" />
              </button>
            ))}
          </div>
          <span className="dsh-gomoku-levels-hint">{t(`level.${snapshot.level}Hint`)}</span>
        </div>

        <div className="dsh-gomoku-levels" role="group" aria-label={t('color.label')}>
          <span className="dsh-gomoku-levels-label">{t('color.label')}</span>
          <div className="dsh-gomoku-levels-options">
            {COLORS.map(color => (
              <button
                key={color}
                type="button"
                className={`dsh-gomoku-level${humanColor === color ? ' is-active' : ''}`}
                aria-pressed={humanColor === color}
                disabled={!canChooseColor || humanColor === color}
                title={canChooseColor ? t(`color.${color}Hint`) : t('color.locked')}
                onClick={() => game.setHumanColor(color)}
              >
                {t(`color.${color}`)}
              </button>
            ))}
          </div>
          <span className="dsh-gomoku-levels-hint">{canChooseColor ? t(`color.${humanColor}Hint`) : t('color.locked')}</span>
        </div>

        <label className="dsh-gomoku-book" title={t('book.hint')}>
          <input
            type="checkbox"
            className="dsh-gomoku-book-check"
            checked={snapshot.bookEnabled === true}
            disabled={snapshot.phase === 'thinking'}
            onChange={event => game.setBookEnabled(event.target.checked)}
          />
          <span>{t('book.allow')}</span>
          <span className="dsh-gomoku-book-hint">{t('book.hint')}</span>
        </label>

        <div className="dsh-gomoku-players">
          <span className={`dsh-gomoku-player${canPlay ? ' is-active' : ''}`}>
            <span className={`dsh-gomoku-stone-chip is-${humanColor}`} aria-hidden="true" />
            <span>{t(`players.you.${humanColor}`)}</span>
          </span>
          <span className={`dsh-gomoku-player${snapshot.phase !== 'error' && aiTurn ? ' is-active' : ''}`}>
            <span className={`dsh-gomoku-stone-chip is-${aiColor}`} aria-hidden="true" />
            <span>{t(`players.ai.${aiColor}`)}</span>
          </span>
        </div>

        <div
          className={`dsh-gomoku-status is-${view.tone}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-busy={view.busy === true}
        >
          <span className="dsh-gomoku-status-icon"><StatusGlyph tone={view.tone} /></span>
          <div className="dsh-gomoku-status-copy">
            <p className="dsh-gomoku-status-title">{view.title}</p>
            {view.detail !== '' && <p className="dsh-gomoku-status-detail">{view.detail}</p>}
          </div>
        </div>

        {showThought && (
          <section className={`dsh-gomoku-thought${snapshot.phase === 'thinking' ? ' is-live' : ''}${thoughtOpen ? '' : ' is-collapsed'}`} aria-label={t('thought.title')}>
            <div className="dsh-gomoku-thought-head">
              <span className="dsh-gomoku-thought-title">
                {snapshot.phase === 'thinking' && <span className="dsh-gomoku-thought-dot" aria-hidden="true" />}
                {t('thought.title')}
              </span>
              <span className="dsh-gomoku-thought-meta">
                {t(snapshot.phase === 'thinking' ? 'thought.live' : 'thought.done')} · {thoughtTime}s
              </span>
              {snapshot.phase === 'thinking' && (
                <button type="button" className="dsh-gomoku-stop" onClick={game.stop}>
                  {t('action.stop')}
                </button>
              )}
              {snapshot.phase !== 'thinking' && (
                <button type="button" className="dsh-gomoku-stop" aria-expanded={thoughtOpen} onClick={() => setThoughtOpen(open => !open)}>
                  {t(thoughtOpen ? 'thought.hide' : 'thought.show')}
                </button>
              )}
            </div>
            {thoughtOpen && (
              <div ref={thoughtRef} className="dsh-gomoku-thought-body">
                {snapshot.thinkingText === ''
                  ? <span className="dsh-gomoku-thought-wait">{t('thought.waiting')}</span>
                  : snapshot.thinkingText}
              </div>
            )}
          </section>
        )}

        {retryable && (
          <button type="button" className="dsh-gomoku-retry" onClick={game.retry}>
            <RefreshIcon />
            <span>{t('action.retry')}</span>
          </button>
        )}

        <div className="dsh-gomoku-board-area">
          <div
            ref={boardRef}
            className="dsh-gomoku-board"
            role="group"
            aria-label={t('board.label')}
          >
            <svg className="dsh-gomoku-lines" viewBox="0 0 480 480" aria-hidden="true" focusable="false">
              <defs>
                <radialGradient id={`${gradientPrefix}-black`} cx="35%" cy="30%" r="72%">
                  <stop offset="0%" stopColor="#697480" />
                  <stop offset="43%" stopColor="#29313b" />
                  <stop offset="100%" stopColor="#080c11" />
                </radialGradient>
                <radialGradient id={`${gradientPrefix}-white`} cx="35%" cy="28%" r="76%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="50%" stopColor="#f4f6f7" />
                  <stop offset="100%" stopColor="#ccd3da" />
                </radialGradient>
              </defs>
              <g stroke="#4e3219" strokeOpacity="0.7" strokeWidth="1.08">
                {GRID_COORDS.map(position => (
                  <path key={`line-${position}`} d={`M16 ${position}H464M${position} 16V464`} />
                ))}
              </g>
              <rect x="16" y="16" width="448" height="448" fill="none" stroke="#4e3219" strokeOpacity="0.86" strokeWidth="1.8" />
              <g fill="#4a2f18" fillOpacity="0.86">
                {STAR_POINTS.map(([col, row]) => (
                  <circle key={`star-${col}-${row}`} cx={GRID_COORDS[col]} cy={GRID_COORDS[row]} r="3.15" />
                ))}
              </g>
              {board.map((value, index) => {
                if (value === EMPTY) return null;
                const { x, y } = coordinate(index);
                const black = value === BLACK;
                return (
                  <g key={`stone-${index}`}>
                    <circle cx={x + 0.8} cy={y + 1.15} r="13.2" fill="#4c2e12" fillOpacity="0.18" />
                    <circle
                      cx={x}
                      cy={y}
                      r="13.4"
                      fill={`url(#${gradientPrefix}-${black ? 'black' : 'white'})`}
                      stroke={black ? '#06090d' : '#9ca18f'}
                      strokeWidth="0.8"
                    />
                    {black ? (
                      <ellipse cx={x - 4.1} cy={y - 4.6} rx="3.5" ry="2.05" fill="#ffffff" fillOpacity="0.17" transform={`rotate(-28 ${x - 4.1} ${y - 4.6})`} />
                    ) : (
                      <ellipse cx={x - 4} cy={y - 4.5} rx="3.4" ry="1.9" fill="#ffffff" fillOpacity="0.72" transform={`rotate(-28 ${x - 4} ${y - 4.5})`} />
                    )}
                    {winCells.has(index) && (
                      <circle className="dsh-gomoku-win-ring" cx={x} cy={y} r="14.65" strokeWidth="2.15" />
                    )}
                    {lastMove === index && (
                      <circle cx={x} cy={y} r="2.65" fill={black ? '#ffd17a' : '#6b4b27'} />
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="dsh-gomoku-cells">
              {board.map((value, index) => {
                const row = Math.floor(index / BOARD_SIZE);
                const col = index % BOARD_SIZE;
                const stoneKey = value === BLACK ? 'stone.black' : value === WHITE ? 'stone.white' : 'stone.empty';
                const label = t('cell.label', {
                  row: row + 1,
                  col: String.fromCharCode(65 + col),
                  state: t(stoneKey),
                });
                const isPlayable = canPlay && value === EMPTY;
                return (
                  <button
                    key={index}
                    type="button"
                    className="dsh-gomoku-cell"
                    data-cell={index}
                    aria-label={label}
                    disabled={!isPlayable}
                    tabIndex={isPlayable && index === activeCursor ? 0 : -1}
                    onClick={() => {
                      if (isPlayable) game.place(row, col);
                    }}
                    onFocus={() => {
                      if (isPlayable && cursor !== index) setCursor(index);
                    }}
                    onKeyDown={event => onCellKeyDown(event, row, col)}
                  >
                    {isPlayable && <span className="dsh-gomoku-ghost" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {snapshot.saveFailed && <p className="dsh-gomoku-note" role="status">{t('note.persistence')}</p>}
        <p className="dsh-gomoku-footnote">{t('footer.note')}</p>
      </div>
      {closePrompt !== null && (
        <div
          className="dsh-gomoku-modal-backdrop"
          onMouseDown={event => { if (event.target === event.currentTarget) game.cancelTabClose(); }}
          onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); game.cancelTabClose(); } }}
        >
          <div className="dsh-gomoku-modal" role="dialog" aria-modal="true" aria-labelledby="dsh-gomoku-close-title">
            <p id="dsh-gomoku-close-title" className="dsh-gomoku-modal-title">{t('close.title')}</p>
            <p className="dsh-gomoku-modal-detail">{t('close.detail')}</p>
            <div className="dsh-gomoku-modal-actions">
              <button type="button" className="dsh-gomoku-modal-btn is-primary" autoFocus onClick={() => finishClose(true)}>
                {t('close.save')}
              </button>
              <button type="button" className="dsh-gomoku-modal-btn is-danger" onClick={() => finishClose(false)}>
                {t('close.discard')}
              </button>
              <button type="button" className="dsh-gomoku-modal-btn" onClick={game.cancelTabClose}>
                {t('close.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
