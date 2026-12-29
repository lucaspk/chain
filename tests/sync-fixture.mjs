import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

export async function loadSyncModule(local) {
  const context = vm.createContext({ Date, console, navigator: { onLine: true }, setTimeout, clearTimeout });
  const db = new vm.SyntheticModule(Object.keys(local), function () {
    for (const [name, value] of Object.entries(local)) this.setExport(name, value);
  }, { context });
  const store = new vm.SyntheticModule(['createFirestoreStore'], function () {
    this.setExport('createFirestoreStore', () => { throw new Error('Use an injected Firestore store in unit tests'); });
  }, { context });
  const module = new vm.SourceTextModule(await readFile(new URL('../firebase-sync.js', import.meta.url), 'utf8'), { context });
  await module.link(specifier => {
    if (specifier === './db.js') return db;
    if (specifier === './firestore-store.js') return store;
    throw new Error(`Unexpected sync import: ${specifier}`);
  });
  await module.evaluate();
  return module.namespace;
}

export async function loadFirestoreModule() {
  // The SDK and adapter must share a realm: Firestore rejects cross-realm objects.
  return import(new URL('../firestore-store.js', import.meta.url));
}

export function remoteFixture() {
  const habits = new Map();
  const checkIns = new Map();
  const calls = [];
  return {
    habits, checkIns, calls, reads: 0,
    async applyOperation(operation) {
      calls.push(operation.id);
      const data = structuredClone(operation.payload);
      if (operation.type === 'habit.delete') {
        habits.delete(data.id);
        for (const [id, item] of checkIns) if (item.habitId === data.id) checkIns.delete(id);
      } else if (operation.type.startsWith('habit.')) {
        habits.set(data.id, data);
      } else {
        checkIns.set(`${data.habitId}:${data.date}`, { ...data, completed: operation.type === 'checkIn.create' });
      }
    },
    async fetchState() {
      this.reads++;
      return {
        habits: structuredClone([...habits.values()]),
        checkIns: structuredClone([...checkIns.entries()].filter(([, item]) => item.completed).map(([id, item]) => ({ ...item, id }))),
      };
    },
  };
}

export function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
