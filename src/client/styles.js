/** Component-local stylesheet. Theme tokens own the UI; warm board colors are artwork. */
export const CSS = `
.dsh-gomoku {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  overflow: auto;
  padding: 18px 18px 28px;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
}
.dsh-gomoku *, .dsh-gomoku *::before, .dsh-gomoku *::after { box-sizing: border-box; }
.dsh-gomoku-inner {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dsh-gomoku-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.dsh-gomoku-titles { min-width: 0; }
.dsh-gomoku-title {
  margin: 0;
  font-size: 18px;
  line-height: 26px;
  font-weight: 650;
  letter-spacing: 0.01em;
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-gomoku-subtitle {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary, #59636e);
}
.dsh-gomoku-new, .dsh-gomoku-retry {
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
.dsh-gomoku-new {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1, #c8ced4));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-brand-primary, #1f6feb);
  font-size: 12px;
  font-weight: 550;
  line-height: 18px;
  white-space: nowrap;
}
.dsh-gomoku-new:hover {
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1, #f2f5f8));
  border-color: var(--dsw-alias-brand-primary, #1f6feb);
}
.dsh-gomoku-new:active { transform: translateY(0.5px); }
.dsh-gomoku-retry {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1, #c8ced4));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 12px;
  font-weight: 550;
  line-height: 18px;
}
.dsh-gomoku-retry:hover { background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1, #f2f5f8)); }
.dsh-gomoku-new:focus-visible, .dsh-gomoku-retry:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #1f6feb);
  outline-offset: 2px;
}
.dsh-gomoku-players {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  border: 1px solid var(--dsw-alias-border-l1, #dde1e5);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
}
.dsh-gomoku-player {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary, #59636e);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.dsh-gomoku-player.is-active {
  color: var(--dsw-alias-label-primary, #1f2328);
  font-weight: 600;
}
.dsh-gomoku-stone-chip {
  display: inline-block;
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.28), 0 1px 2px rgba(20, 20, 20, 0.25);
}
.dsh-gomoku-stone-chip.is-black {
  background: radial-gradient(circle at 35% 30%, #68717c 0%, #29313b 46%, #0c1016 100%);
  border: 0.5px solid #0a0d12;
}
.dsh-gomoku-stone-chip.is-white {
  background: radial-gradient(circle at 35% 30%, #ffffff 0%, #f4f5f6 48%, #d9dee4 100%);
  border: 0.5px solid #b3bcc5;
}
.dsh-gomoku-status {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: 58px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1, #dde1e5);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  transition: border-color 0.15s ease;
}
.dsh-gomoku-status.is-thinking { border-color: var(--dsw-alias-border-l2, var(--dsw-alias-border-l1, #c8ced4)); }
.dsh-gomoku-status.is-won { border-color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dsh-gomoku-status.is-lost, .dsh-gomoku-status.is-error { border-color: var(--dsw-alias-state-error-primary, #cf222e); }
.dsh-gomoku-status.is-draw { border-color: var(--dsw-alias-border-l2, #c8ced4); }
.dsh-gomoku-status-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #f3f5f7));
  color: var(--dsw-alias-label-secondary, #59636e);
}
.dsh-gomoku-status.is-won .dsh-gomoku-status-icon { color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dsh-gomoku-status.is-lost .dsh-gomoku-status-icon,
.dsh-gomoku-status.is-error .dsh-gomoku-status-icon { color: var(--dsw-alias-state-error-primary, #cf222e); }
.dsh-gomoku-status.is-thinking .dsh-gomoku-status-icon { color: var(--dsw-alias-brand-primary, #1f6feb); }
.dsh-gomoku-status-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-gomoku-status-title {
  margin: 0;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 13px;
  line-height: 19px;
  font-weight: 650;
}
.dsh-gomoku-status.is-won .dsh-gomoku-status-title { color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dsh-gomoku-status.is-lost .dsh-gomoku-status-title,
.dsh-gomoku-status.is-error .dsh-gomoku-status-title { color: var(--dsw-alias-state-error-primary, #cf222e); }
.dsh-gomoku-status-detail {
  margin: 0;
  color: var(--dsw-alias-label-secondary, #59636e);
  font-size: 11.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.dsh-gomoku-spinner {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  border: 2px solid var(--dsw-alias-border-l1, #dbe0e5);
  border-top-color: currentColor;
  animation: dsh-gomoku-spin 0.85s linear infinite;
}
@keyframes dsh-gomoku-spin { to { transform: rotate(360deg); } }
.dsh-gomoku-board-area { width: 100%; max-width: 520px; margin: 0 auto; }
.dsh-gomoku-board {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  border: 1px solid rgba(92, 58, 25, 0.48);
  border-radius: 14px;
  background:
    radial-gradient(circle at 24% 15%, rgba(255, 246, 217, 0.42) 0%, rgba(255, 246, 217, 0) 48%),
    repeating-linear-gradient(4deg, rgba(92, 58, 25, 0.045) 0, rgba(92, 58, 25, 0.045) 1px, transparent 1px, transparent 8px),
    linear-gradient(145deg, #e6c28c 0%, #d9ad74 47%, #cc9d62 100%);
  box-shadow: 0 1px 2px rgba(60, 36, 10, 0.2), 0 8px 24px rgba(60, 36, 10, 0.13), inset 0 1px 0 rgba(255, 255, 255, 0.38);
  user-select: none;
  -webkit-user-select: none;
  isolation: isolate;
}
.dsh-gomoku-lines {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.dsh-gomoku-win-ring {
  fill: none;
  stroke: var(--dsw-alias-state-success-primary, #1a7f37);
  stroke-width: 2.3;
}
.dsh-gomoku-cells {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  grid-template-columns: repeat(15, minmax(0, 1fr));
  grid-template-rows: repeat(15, minmax(0, 1fr));
}
.dsh-gomoku-cell {
  appearance: none;
  -webkit-appearance: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.dsh-gomoku-cell:disabled { cursor: default; }
.dsh-gomoku-cell:focus { outline: none; }
.dsh-gomoku-cell:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #1f6feb);
  outline-offset: -3px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1f6feb) 15%, transparent);
}
.dsh-gomoku-ghost {
  display: block;
  width: 82%;
  height: 82%;
  border-radius: 50%;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle at 35% 30%, #68717c 0%, #29313b 46%, #0c1016 100%);
  box-shadow: 0 1px 2px rgba(36, 22, 8, 0.24);
  transition: opacity 0.08s ease;
}
.dsh-gomoku-cell:not(:disabled):hover .dsh-gomoku-ghost { opacity: 0.34; }
.dsh-gomoku-cell:not(:disabled):active .dsh-gomoku-ghost { opacity: 0.52; }
.dsh-gomoku-levels {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}
.dsh-gomoku-levels-label {
  flex: none;
  color: var(--dsw-alias-label-secondary, #59636e);
  font-size: 11.5px;
  font-weight: 600;
}
.dsh-gomoku-levels-options {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #f1f4f7));
}
.dsh-gomoku-level {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 3px 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #59636e);
  font-family: inherit;
  font-size: 12px;
  font-weight: 550;
  line-height: 18px;
  cursor: pointer;
}
.dsh-gomoku-level-meme {
  width: 30px;
  height: 28px;
  border-radius: 5px;
  object-fit: cover;
  flex: none;
  pointer-events: none;
  transform-origin: left center;
  transition: transform 150ms ease, box-shadow 150ms ease;
}
.dsh-gomoku-level:hover .dsh-gomoku-level-meme,
.dsh-gomoku-level:focus-visible .dsh-gomoku-level-meme {
  transform: scale(2.15);
  box-shadow: 0 6px 18px rgba(31, 35, 40, 0.28);
}
.dsh-gomoku-level:hover:not(:disabled) { color: var(--dsw-alias-label-primary, #1f2328); }
.dsh-gomoku-level.is-active {
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-brand-primary, #1f6feb);
  font-weight: 650;
  box-shadow: 0 1px 2px rgba(31, 35, 40, 0.12);
}
.dsh-gomoku-level:disabled { cursor: default; }
.dsh-gomoku-level:focus-visible, .dsh-gomoku-stop:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #1f6feb);
  outline-offset: 1px;
}
.dsh-gomoku-levels-hint {
  margin-left: auto;
  color: var(--dsw-alias-label-secondary, #66707a);
  font-size: 11px;
  line-height: 16px;
}
.dsh-gomoku-book {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 7px;
  cursor: pointer;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 12px;
  line-height: 18px;
}
.dsh-gomoku-book-check {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary, #1f6feb);
  cursor: pointer;
}
.dsh-gomoku-book-check:disabled { cursor: default; }
.dsh-gomoku-book-hint {
  color: var(--dsw-alias-label-secondary, #66707a);
  font-size: 11px;
  line-height: 16px;
}
.dsh-gomoku-thought {
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, #dde1e5);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
}
.dsh-gomoku-thought.is-live {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1f6feb) 36%, var(--dsw-alias-border-l1, #dde1e5));
}
.dsh-gomoku-thought-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 6px 11px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e8eb);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #f6f8fa));
}
.dsh-gomoku-thought.is-collapsed .dsh-gomoku-thought-head { border-bottom: 0; }
.dsh-gomoku-thought-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
}
.dsh-gomoku-thought-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary, #1f6feb);
  animation: dsh-gomoku-pulse 1.15s ease-in-out infinite;
}
@keyframes dsh-gomoku-pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
.dsh-gomoku-thought-meta {
  color: var(--dsw-alias-label-secondary, #66707a);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dsh-gomoku-stop {
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  margin-left: auto;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1, #c8ced4));
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-secondary, #59636e);
  font-family: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-gomoku-stop:hover { color: var(--dsw-alias-label-primary, #1f2328); }
.dsh-gomoku-thought-body {
  max-height: 150px;
  overflow: auto;
  padding: 9px 11px 10px;
  color: var(--dsw-alias-label-secondary, #4b5560);
  font-size: 12px;
  line-height: 1.68;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  scrollbar-width: thin;
}
.dsh-gomoku-thought-wait { color: var(--dsw-alias-label-secondary, #66707a); opacity: 0.82; }
.dsh-gomoku-note {
  margin: -4px 0 0;
  color: var(--dsw-alias-state-warn-primary, #9a6700);
  font-size: 11.5px;
  line-height: 17px;
}
.dsh-gomoku-footnote {
  margin: 0;
  text-align: center;
  color: var(--dsw-alias-label-secondary, #66707a);
  font-size: 11px;
  line-height: 17px;
}
.dsh-gomoku-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(2px);
}
.dsh-gomoku-modal {
  width: min(360px, 100%);
  padding: 20px;
  border: 1px solid var(--dsw-alias-border-l1, #dde1e5);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-primary, #1f2328);
  box-shadow: 0 18px 50px rgba(15, 23, 42, 0.24);
  font-family: inherit;
}
.dsh-gomoku-modal-title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 650;
  line-height: 24px;
}
.dsh-gomoku-modal-detail {
  margin: 0;
  color: var(--dsw-alias-label-secondary, #59636e);
  font-size: 12.5px;
  line-height: 20px;
}
.dsh-gomoku-modal-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}
.dsh-gomoku-modal-btn {
  appearance: none;
  -webkit-appearance: none;
  padding: 6px 12px;
  border: 1px solid var(--dsw-alias-border-l1, #dde1e5);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2328);
  font: inherit;
  font-size: 12.5px;
  font-weight: 550;
  line-height: 20px;
  cursor: pointer;
}
.dsh-gomoku-modal-btn:hover { background: var(--dsw-alias-bg-layer-2, #f1f4f7); }
.dsh-gomoku-modal-btn.is-primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary, #1f6feb);
  color: #ffffff;
}
.dsh-gomoku-modal-btn.is-primary:hover { background: var(--dsw-alias-brand-primary, #1f6feb); filter: brightness(1.06); }
.dsh-gomoku-modal-btn.is-danger { color: var(--dsw-alias-state-error-primary, #c93c37); }
.dsh-gomoku-modal-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #1f6feb); outline-offset: 2px; }
@media (max-width: 340px) {
  .dsh-gomoku { padding: 14px 12px 24px; }
  .dsh-gomoku-players { padding: 7px 8px; gap: 4px; }
  .dsh-gomoku-player { gap: 5px; font-size: 11.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-gomoku-spinner { animation: none; border-top-color: var(--dsw-alias-border-l1, #dbe0e5); border-right-color: currentColor; }
  .dsh-gomoku-thought-dot { animation: none; }
  .dsh-gomoku-new, .dsh-gomoku-retry, .dsh-gomoku-status, .dsh-gomoku-ghost { transition: none; }
}
`;
