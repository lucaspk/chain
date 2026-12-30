import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { IDBFactory } from 'fake-indexeddb';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const dbSource = await readFile(new URL('../db.js', import.meta.url), 'utf8');
const syncSource = await readFile(new URL('../firebase-sync.js', import.meta.url), 'utf8');
const htmlSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');

class Element {
  listeners = new Map();
  innerHTML = '';
  textContent = '';
  value = '';
  disabled = false;
  hidden = false;
  open = false;
  dataset = {};
  attributes = new Map();
  classes = new Set();
  children = new Map();
  classList = {
    add: name => this.classes.add(name),
    remove: name => this.classes.delete(name),
    contains: name => this.classes.has(name),
    toggle: (name, enabled = !this.classes.has(name)) => enabled ? this.classes.add(name) : this.classes.delete(name),
  };
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  async fire(type, event = {}) {
    await Promise.all((this.listeners.get(type) ?? []).map(listener => listener(event)));
  }
  removeEventListener(type, listener) {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter(item => item !== listener));
  }
  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new Element());
    return this.children.get(selector);
  }
  querySelectorAll() { return []; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
}

export async function browser({ now = '2026-12-26T12:00:00-03:00', seed, remoteStore, signInError, cachedSession = null, deferAuth = false, authUser = { uid: 'owner', email: 'lucassdyas9@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] } } = {}) {
  let instant = new Date(now).getTime();
  class ClockDate extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  const document = new Element();
  for (const [tag, id] of [...htmlSource.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(match => [match[0], match[1]])) {
    const element = document.querySelector(`#${id}`);
    element.hidden = /\shidden(?:\s|>)/.test(tag);
    element.disabled = /\sdisabled(?:\s|>)/.test(tag);
  }
  document.body = new Element();
  document.visibilityState = 'visible';
  document.hidden = false;
  const views = ['today', 'history', 'archive'].map(view => {
    const button = new Element();
    button.dataset.view = view;
    return button;
  });
  document.querySelectorAll = selector => selector === '[data-view]' ? views : [];
  const form = document.querySelector('#habit-form');
  form.elements = Object.fromEntries(['name', 'intentions', 'description', 'icon'].map(name => [name, new Element()]));
  form.reset = () => Object.values(form.elements).forEach(input => { input.value = ''; });
  const window = new Element();
  const indexedDB = new IDBFactory();
  const openDatabase = indexedDB.open.bind(indexedDB);
  let failNextOpen = false;
  indexedDB.open = (...args) => {
    if (!failNextOpen) return openDatabase(...args);
    failNextOpen = false;
    const request = { error: new Error('Falha de armazenamento simulada') };
    setImmediate(() => request.onerror());
    return request;
  };
  const timers = new Map();
  let timerId = 0;
  window.setTimeout = (callback, delay = 0) => {
    timers.set(++timerId, { callback, at: instant + delay });
    return timerId;
  };
  window.clearTimeout = id => timers.delete(id);
  const context = vm.createContext({
    document, window, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} },
    Date: ClockDate, indexedDB, crypto: globalThis.crypto, structuredClone,
    setTimeout: window.setTimeout, clearTimeout: window.clearTimeout,
    console: { ...console, error() {} },
    FormData: class { get(name) { return form.elements[name]?.value; } },
  });
  const dbModule = new vm.SourceTextModule(dbSource, { context, identifier: 'db.js' });
  await dbModule.link(() => { throw new Error('Unexpected database import'); });
  await dbModule.evaluate();
  const db = dbModule.namespace;
  if (seed) await seed(db, indexedDB);
  let syncListener;
  const syncCalls = { starts: 0, stops: 0, requests: 0, manual: 0 };
  let syncModule;
  if (remoteStore) {
    const adapter = new vm.SyntheticModule(['createFirestoreStore'], function () {
      this.setExport('createFirestoreStore', async () => remoteStore);
    }, { context });
    syncModule = new vm.SourceTextModule(syncSource, { context });
    await syncModule.link(specifier => {
      if (specifier === './db.js') return dbModule;
      if (specifier === './firestore-store.js') return adapter;
      throw new Error(`Unexpected sync import: ${specifier}`);
    });
  } else {
    syncModule = new vm.SyntheticModule(['requestBackgroundSync', 'startSync', 'stopSync', 'syncPendingChanges'], function () {
      this.setExport('requestBackgroundSync', () => { syncCalls.requests++; });
      this.setExport('startSync', listener => {
        syncCalls.starts++;
        syncListener = listener;
        return listener({ phase: 'synced', pendingCount: 0 });
      });
      this.setExport('stopSync', () => { syncCalls.stops++; syncListener = null; });
      this.setExport('syncPendingChanges', () => { syncCalls.manual++; });
    }, { context });
  }
  let sessionListener;
  const authCalls = { observations: 0 };
  const emitSession = async (user, message = '') => {
    const allowed = user?.email === 'lucassdyas9@gmail.com' && user.emailVerified === true
      && user.providerData?.some(provider => provider.providerId === 'google.com');
    await sessionListener?.(allowed ? user : null, message || (user && !allowed ? 'Conta não autorizada.' : ''));
  };
  let authErrorListener;
  const authModule = new vm.SyntheticModule(['observeSession', 'signInWithGoogle', 'signOutAccount', 'readCachedSession', 'clearCachedSession'], function () {
    this.setExport('readCachedSession', () => cachedSession);
    this.setExport('clearCachedSession', () => { cachedSession = null; });
    this.setExport('observeSession', async (listener, onError) => {
      authCalls.observations++;
      sessionListener = listener;
      authErrorListener = onError;
      if (!deferAuth) await emitSession(authUser);
      return () => { sessionListener = null; };
    });
    this.setExport('signInWithGoogle', async () => {
      if (signInError) throw signInError;
      return emitSession({ uid: 'owner', email: 'lucassdyas9@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] });
    });
    this.setExport('signOutAccount', async () => emitSession(null));
  }, { context });
  const appModule = new vm.SourceTextModule(appSource, { context, identifier: 'app.js' });
  await appModule.link(specifier => {
    if (specifier === './db.js') return dbModule;
    if (specifier === './firebase-sync.js') return syncModule;
    if (specifier === './firebase-auth.js') return authModule;
    throw new Error(`Unexpected import: ${specifier}`);
  });
  await appModule.evaluate();
  const settle = async () => {
    for (let i = 0; i < 12; i++) await new Promise(setImmediate);
  };
  await settle();
  return {
    db, document, window, form, settle, emitSession, syncCalls, authCalls,
    emitAuthError: error => authErrorListener(error),
    emitSyncStatus: async status => syncListener?.(status),
    flushSync: options => syncModule.namespace.syncPendingChanges(options),
    failNextOpen() { failNextOpen = true; },
    get html() { return document.querySelector('#view-content').innerHTML; },
    setNow(value) { instant = new Date(value).getTime(); },
    async advance(milliseconds) {
      instant += milliseconds;
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= instant);
      for (const [id, timer] of due) {
        timers.delete(id);
        await timer.callback();
      }
      await settle();
    },
    async click(action, habitId) {
      const button = new Element();
      button.dataset = { action, habitId };
      if (action === 'toggle') {
        const tag = [...document.querySelector('#view-content').innerHTML.matchAll(/<button\b[^>]*>/g)]
          .map(match => match[0])
          .find(tag => tag.includes('data-action="toggle"') && tag.includes(`data-habit-id="${habitId}"`));
        const pressed = tag?.match(/aria-pressed="([^"]*)"/)?.[1];
        if (pressed !== undefined) button.setAttribute('aria-pressed', pressed);
      }
      await document.querySelector('#view-content').fire('click', { target: { closest: () => button } });
    },
    async navigate(view) {
      await views.find(button => button.dataset.view === view).fire('click');
      await settle();
    },
    async submit(name = 'Ler') {
      form.elements.name.value = name;
      form.elements.icon.value = '📚';
      await form.fire('submit', { preventDefault() {} });
    },
  };
}

export const fields = { name: 'Ler', icon: '📚', intentions: '', description: '' };
export async function habitId(db) { return (await db.getAppState()).habits[0].id; }

export async function patchStoredState(indexedDB, update) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ritmo-local', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('state', 'readwrite');
      const store = transaction.objectStore('state');
      const request = store.get('main');
      request.onsuccess = () => {
        update(request.result);
        store.put(request.result);
      };
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
