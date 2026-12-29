import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId } from './browser.mjs';
import { loadSyncModule, remoteFixture } from './sync-fixture.mjs';

function events() {
  const listeners = new Map();
  return {
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
    async fire(type, event = {}) { await Promise.all([...listeners.get(type) ?? []].map(callback => callback(event))); },
  };
}
function platform(online = true) {
  const timers = new Map();
  let id = 0;
  return {
    window: { ...events(), setTimeout(callback) { timers.set(++id, callback); return id; }, clearTimeout(key) { timers.delete(key); } },
    document: { ...events(), visibilityState: 'visible' },
    navigator: { onLine: online, serviceWorker: events() },
    timers,
    async retry() { const [key, callback] = timers.entries().next().value; timers.delete(key); await callback(); },
  };
}
async function fixture(online = true) {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const remote = remoteFixture();
  const module = await loadSyncModule(app.db);
  const service = module.createSyncService({ local: app.db, getStore: async () => remote });
  const environment = platform(online);
  const statuses = [];
  const controller = module.createSyncController({ local: app.db, service, platform: environment });
  return { app, remote, service, environment, statuses, controller, start: () => controller.start(status => statuses.push(status)) };
}

test('sem rede, salva localmente e envia ao receber online, sem depender de Background Sync', async () => {
  const { app, remote, environment, statuses, start } = await fixture(false);
  await start();
  assert.equal(statuses.at(-1).phase, 'offline');
  assert.equal(remote.calls.length, 0);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  environment.navigator.onLine = true;
  await environment.window.fire('online');
  assert.equal(remote.calls.length, 1);
  assert.equal(statuses.at(-1).phase, 'synced');
});

test('falha transitória exibe erro e tenta novamente automaticamente mantendo os dados', async () => {
  const { app, remote, environment, statuses, start } = await fixture();
  const write = remote.applyOperation.bind(remote);
  let fail = true;
  remote.applyOperation = async operation => { if (fail) throw new Error('rede indisponível'); await write(operation); };
  await start();
  assert.equal(statuses.at(-1).phase, 'error');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal(environment.timers.size, 1);
  fail = false;
  await environment.retry();
  assert.equal(statuses.at(-1).phase, 'synced');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('voltar ao app por foco ou visibilidade e receber aviso do service worker sincronizam', async () => {
  const { remote, environment, start } = await fixture();
  await start();
  const reads = remote.reads;
  await environment.window.fire('focus');
  await environment.document.fire('visibilitychange');
  await environment.navigator.serviceWorker.fire('message', { data: { type: 'CHAIN_SYNC_PENDING' } });
  assert.equal(remote.reads, reads + 3);
});

test('logout desliga os gatilhos e as tentativas pendentes', async () => {
  const { remote, environment, controller, start } = await fixture();
  remote.applyOperation = async () => { throw new Error('offline'); };
  await start();
  assert.equal(environment.timers.size, 1);
  controller.stop();
  assert.equal(environment.timers.size, 0);
  const reads = remote.reads;
  await environment.window.fire('online');
  await environment.window.fire('focus');
  assert.equal(remote.reads, reads);
});

test('não anuncia tudo salvo se uma nova alteração apareceu no fim do envio', async () => {
  const { app, remote, service, statuses, start } = await fixture();
  const sync = service.sync.bind(service);
  let first = true;
  service.sync = async options => {
    const result = await sync(options);
    if (first) {
      first = false;
      await app.db.updateHabit(await habitId(app.db), { ...fields, name: 'Alteração no fim do envio' });
    }
    return result;
  };
  await start();
  assert.equal([...remote.habits.values()][0].name, 'Alteração no fim do envio');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
  assert.equal(statuses.at(-1).phase, 'synced');
});
