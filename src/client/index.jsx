/** Client half: register the right-sidebar Gomoku tab and keep its session games alive. */
import { zh, en } from './locales.js';
import { createGameHub } from './store.js';
import { GomokuBoard, GomokuTitle, GomokuGlyph } from './view.jsx';

export { GomokuBoard, GomokuTitle, GomokuGlyph };

export const PACKAGE_NAME = '@dsh-local/view-e6f9a8ea-267b-46e7-a095-b67eb5a16f02';
export const KIND = 'gomoku-e6f9a8ea-267b-46e7-a095-b67eb5a16f02';
const NS = 'gomokuE6f9a8ea';

export const inject = ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'connection'];

/**
 * The plugin never opens a tab by itself: the user chooses 五子棋 from the
 * right-sidebar guide, or DSH restores a tab that is already in its layout.
 * The effect owns dictionaries, tab/body/title registrations, Rapfi heartbeat
 * re-registration and teardown.
 */
export function apply(ctx) {
  ctx.effect(() => {
    let active = true;
    const hub = createGameHub(ctx.connection);
    const disposers = [];

    const wakeMountedBook = () => {
      if (!active) return;
      const sessionId = ctx.sidebarRight.mounted.getSnapshot();
      if (sessionId !== undefined) hub.get(sessionId).startBookHeartbeat();
    };

    let stopMounted = () => {};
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

      stopMounted = ctx.sidebarRight.mounted.subscribe(wakeMountedBook);
      wakeMountedBook();
    } catch (error) {
      active = false;
      stopMounted();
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
      active = false;
      stopMounted();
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
  }, 'gomoku: right-sidebar board, titles, heartbeat and teardown');
}
