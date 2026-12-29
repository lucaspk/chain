import * as localStore from "./db.js";
import { createFirestoreStore } from "./firestore-store.js";

const operationTypes = new Set(["habit.create", "habit.update", "habit.delete", "checkIn.create", "checkIn.delete"]);

export function createSyncService({ local = localStore, getStore = createFirestoreStore } = {}) {
  let running;
  let requested = false;
  let pullRequested = false;

  function sync({ pull = true } = {}) {
    requested = true;
    pullRequested ||= pull;
    if (running) return running;
    running = (async () => {
      await local.prepareSyncQueue();
      const remote = await getStore();
      let state;
      do {
        requested = false;
        let operation;
        while ((operation = (await local.getAppState()).pendingOperations[0])) {
          if (!operationTypes.has(operation.type)) throw new Error(`Tipo de operação desconhecido: ${operation.type}`);
          await remote.applyOperation(operation);
          await local.acknowledgeOperation(operation.id);
        }
        if (pullRequested) {
          pullRequested = false;
          try {
            const snapshot = await remote.fetchState();
            await local.mergeRemoteState(snapshot);
          } catch (error) {
            pullRequested = true;
            throw error;
          }
        }
        await local.markSyncComplete();
        state = await local.getAppState();
        requested ||= state.pendingOperations.length > 0;
      } while (requested || pullRequested);
      return state;
    })().finally(() => { running = null; });
    return running;
  }
  return { sync };
}

export function createSyncController({ local = localStore, service = createSyncService(), platform = globalThis } = {}) {
  let active = false;
  let session = 0;
  let listener = () => {};
  let retryTimer;
  let failures = 0;
  const win = platform.window;
  const doc = platform.document;
  const navigator = platform.navigator;

  async function request({ pull = true } = {}) {
    if (!active) return;
    const currentSession = session;
    win.clearTimeout(retryTimer);
    const current = () => active && currentSession === session;
    try {
      const state = await local.getAppState();
      if (!current()) return;
      if (navigator.onLine === false) {
        await listener({ phase: "offline", pendingCount: state.pendingOperations.length, lastSyncedAt: state.lastSyncedAt });
        return;
      }
      await listener({ phase: "syncing", pendingCount: state.pendingOperations.length, lastSyncedAt: state.lastSyncedAt });
      await service.sync({ pull });
      if (!current()) return;
      const saved = await local.getAppState();
      if (!current()) return;
      if (saved.pendingOperations.length) return request({ pull: false });
      failures = 0;
      await listener({ phase: "synced", pendingCount: saved.pendingOperations.length, lastSyncedAt: saved.lastSyncedAt });
    } catch (error) {
      if (!current()) return;
      let state;
      try { state = await local.getAppState(); } catch { /* Keep reporting the original failure. */ }
      if (!current()) return;
      await listener({ phase: "error", pendingCount: state?.pendingOperations.length, lastSyncedAt: state?.lastSyncedAt, error });
      win.clearTimeout(retryTimer);
      retryTimer = win.setTimeout(() => request(), Math.min(60_000, 2_000 * 2 ** Math.min(failures++, 5)));
    }
  }

  const onResume = () => request();
  const onVisibility = () => { if (doc.visibilityState === "visible") return request(); };
  const onMessage = (event) => { if (event.data?.type === "CHAIN_SYNC_PENDING") return request(); };

  function stop() {
    active = false;
    session++;
    if (!win) return;
    win.clearTimeout(retryTimer);
    win.removeEventListener("online", onResume);
    win.removeEventListener("focus", onResume);
    doc.removeEventListener("visibilitychange", onVisibility);
    navigator.serviceWorker?.removeEventListener("message", onMessage);
  }

  function start(onStatus) {
    listener = onStatus;
    if (!active) {
      active = true;
      session++;
      win.addEventListener("online", onResume);
      win.addEventListener("focus", onResume);
      doc.addEventListener("visibilitychange", onVisibility);
      navigator.serviceWorker?.addEventListener("message", onMessage);
    }
    return request();
  }

  return { start, stop, request };
}

const service = createSyncService();
const controller = createSyncController({ service });
export const startSync = (onStatus) => controller.start(onStatus);
export const stopSync = () => controller.stop();
export const syncPendingChanges = (options) => controller.request(options);

export function requestBackgroundSync() {
  const sending = controller.request({ pull: false });
  // A foreground attempt always happens, including browsers without SyncManager.
  if (globalThis.navigator?.serviceWorker) {
    navigator.serviceWorker.ready.then((registration) => {
      if (registration.sync) return registration.sync.register("chain-firebase-sync");
    }).catch(() => {});
  }
  return sending;
}
