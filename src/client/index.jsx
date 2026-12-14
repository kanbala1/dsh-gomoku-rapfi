/** Client half: register the right-sidebar Gomoku tab and keep its session games alive. */
import { zh, en } from './locales.js';
import { createGameHub, storageKey, autoOpenStorageKey } from './store.js';
import { GomokuBoard, GomokuTitle, GomokuGlyph } from './view.jsx';

export { GomokuBoard, GomokuTitle, GomokuGlyph };

export const PACKAGE_NAME = 'dsh-gomoku-rapfi';
export const KIND = 'gomoku-e6f9a8ea-267b-46e7-a095-b67eb5a16f02';
const NS = 'gomokuE6f9a8ea';
const AUTO_OPEN_RETRY_MS = 50;
const AUTO_OPEN_MAX_ATTEMPTS = 200;

export const inject = ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'connection'];

/**
 * One effect owns the complete contribution: dictionaries, tab type, title/body
 * registrations, auto-open subscription, live game stores, and teardown.
 */
export function apply(ctx) {
  ctx.effect(() => {
    let active = true;
    const hub = createGameHub(ctx.connection);
    const disposers = [];
    let retryTimer = null;
    let attempts = 0;
    const handledSessions = new Set();

    const clearRetry = () => {
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const hasGameTab = sessionId => ctx.sidebarRight.openTabs.getSnapshot().some(tab => (
      tab.sessionId === sessionId && tab.kind === KIND
    ));
    const shouldAutoOpen = sessionId => {
      try {
        if (globalThis.localStorage.getItem(storageKey(sessionId)) !== null) return true;
        if (globalThis.localStorage.getItem(autoOpenStorageKey(sessionId)) === '1') return true;
      } catch {
        // Storage unavailable: fall through to the blank-session check.
      }
      try {
        const session = ctx.get('sessions')?.binding(sessionId)?.session;
        return session?.getSnapshot?.()?.blank === true;
      } catch {
        return false;
      }
    };
    const wakeMountedBook = () => {
      if (!active) return;
      const sessionId = ctx.sidebarRight.mounted.getSnapshot();
      if (sessionId !== undefined) hub.get(sessionId).startBookHeartbeat();
    };

    const scheduleRetry = () => {
      if (!active || retryTimer !== null) return;
      if (attempts >= AUTO_OPEN_MAX_ATTEMPTS) {
        console.error('[gomoku] the right sidebar was not ready to open the board tab');
        return;
      }
      retryTimer = setTimeout(() => {
        retryTimer = null;
        attemptAutoOpen();
      }, AUTO_OPEN_RETRY_MS);
    };

    const attemptAutoOpen = () => {
      if (!active) return;
      const sessionId = ctx.sidebarRight.mounted.getSnapshot();
      if (sessionId === undefined || handledSessions.has(sessionId)) return;
      if (!shouldAutoOpen(sessionId)) {
        // Old conversations without a saved game must not inherit the board.
        handledSessions.add(sessionId);
        clearRetry();
        for (const tab of [...ctx.sidebarRight.openTabs.getSnapshot()].reverse()) {
          if (tab.sessionId === sessionId && tab.kind === KIND) ctx.sidebarRight.closeIn(tab.sessionId, tab.tabId);
        }
        return;
      }
      if (hasGameTab(sessionId)) {
        handledSessions.add(sessionId);
        clearRetry();
        return;
      }
      handledSessions.add(sessionId);
      try {
        ctx.sidebarRight.openTab(KIND);
        try {
          globalThis.localStorage.setItem(autoOpenStorageKey(sessionId), '1');
        } catch {
          // The in-memory handled set still prevents repeat opens for this runtime.
        }
        attempts = 0;
        clearRetry();
      } catch (error) {
        // `mounted` announces a Session before its seat has adopted the layout store.
        handledSessions.delete(sessionId);
        attempts += 1;
        if (attempts >= AUTO_OPEN_MAX_ATTEMPTS) {
          console.error('[gomoku] the right sidebar was not ready to open the board tab', error);
          return;
        }
        scheduleRetry();
      }
    };

    let stopMounted = () => {};
    let stopInventory = () => {};
    try {
      disposers.push(ctx.locale.register(NS, { zh, en }));
      const t = ctx.locale.bind(NS);
      disposers.push(ctx.sidebarRightTabs.register({
        id: PACKAGE_NAME,
        kind: KIND,
        priority: 'extension',
        title: () => t('tab.title'),
        guide: [{
          id: 'play',
          order: 60,
          title: () => t('tab.title'),
          description: () => t('guide.description'),
          icon: GomokuGlyph,
        }],
      }));
      disposers.push(ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PACKAGE_NAME,
        locale: NS,
        inject: sessionId => ({
          game: hub.get(sessionId),
          closeTab: tabId => ctx.sidebarRight.close(tabId),
        }),
      }, GomokuBoard)));
      disposers.push(ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: PACKAGE_NAME,
        locale: NS,
      }, GomokuTitle)));
      disposers.push(ctx.sidebarRight.registerCloseHandler(KIND, (sessionId, tab) => {
        if (!active) return;
        if (!hub.get(sessionId).interceptTabClose(tab.id)) {
          // sidebar-right keeps the tab open when its close hook throws. Our
          // store exposes the confirmation prompt instead of closing silently.
          throw new Error('gomoku/close-needs-confirmation');
        }
      }));

      stopMounted = ctx.sidebarRight.mounted.subscribe(() => {
        attempts = 0;
        clearRetry();
        attemptAutoOpen();
        wakeMountedBook();
      });
      stopInventory = ctx.sidebarRight.openTabs.subscribe(() => {
        if (active) attemptAutoOpen();
      });
      attemptAutoOpen();
      wakeMountedBook();
    } catch (error) {
      active = false;
      stopMounted();
      stopInventory();
      clearRetry();
      hub.dispose();
      for (const dispose of disposers.reverse()) {
        try {
          const pending = dispose();
          if (pending !== undefined) void Promise.resolve(pending).catch(() => undefined);
        } catch {
          // Roll back the remaining registrations before surfacing the setup failure.
        }
      }
      throw error;
    }

    return async () => {
      // Stop producing opens first, then cancel only this plugin's work and tabs.
      active = false;
      stopMounted();
      stopInventory();
      clearRetry();
      hub.dispose();
      for (const tab of [...ctx.sidebarRight.openTabs.getSnapshot()].reverse()) {
        if (tab.kind === KIND) ctx.sidebarRight.closeIn(tab.sessionId, tab.tabId);
      }
      for (const dispose of disposers.reverse()) {
        try {
          await dispose();
        } catch (error) {
          console.error('[gomoku] contribution cleanup failed', error);
        }
      }
    };
  }, 'gomoku: right-sidebar board, titles, auto-open and teardown');
}
