import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId, patchStoredState } from './browser.mjs';
import { loadSyncModule, remoteFixture, deferred } from './sync-fixture.mjs';

async function setup(seed = db => db.addHabit(fields)) {
  const app = await browser({ seed });
  const remote = remoteFixture();
  const module = await loadSyncModule(app.db);
  return { app, remote, module, service: module.createSyncService({ local: app.db, getStore: async () => remote }) };
}

test('criação e check-in chegam à nuvem antes de esvaziar a fila local', async () => {
  const { app, remote, service } = await setup(async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  });
  const ids = Array.from((await app.db.getAppState()).pendingOperations, operation => operation.id);
  await service.sync();
  assert.deepEqual(remote.calls, ids);
  assert.equal(remote.habits.size, 1);
  assert.equal(remote.checkIns.size, 1);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
  assert.ok((await app.db.getAppState()).lastSyncedAt);
});

test('falha de envio mantém a fila e o próximo ciclo retoma na primeira operação não confirmada', async () => {
  const { app, remote, service } = await setup(async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  });
  const original = remote.applyOperation.bind(remote);
  let fail = true;
  remote.applyOperation = async operation => {
    if (operation.type === 'checkIn.create' && fail) throw new Error('offline');
    return original(operation);
  };
  await assert.rejects(service.sync(), /offline/);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal(remote.habits.size, 1);
  fail = false;
  await service.sync();
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
  assert.equal(remote.checkIns.size, 1);
});

test('nenhuma operação sai da fila enquanto o servidor não confirmar', async () => {
  const { app, remote, service } = await setup();
  const gate = deferred();
  const entered = deferred();
  const original = remote.applyOperation.bind(remote);
  remote.applyOperation = async operation => { entered.resolve(); await gate.promise; await original(operation); };
  const syncing = service.sync();
  await entered.promise;
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal((await app.db.getAppState()).lastSyncedAt, undefined);
  gate.resolve();
  await syncing;
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('edição criada durante um envio não é descartada ao confirmar a operação anterior', async () => {
  const { app, remote, service } = await setup();
  const gate = deferred();
  const entered = deferred();
  const original = remote.applyOperation.bind(remote);
  let first = true;
  remote.applyOperation = async operation => {
    if (first) { first = false; entered.resolve(); await gate.promise; }
    await original(operation);
  };
  const syncing = service.sync();
  await entered.promise;
  await app.db.updateHabit(await habitId(app.db), { ...fields, name: 'Ler mais' });
  gate.resolve();
  await syncing;
  assert.equal([...remote.habits.values()][0].name, 'Ler mais');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('chamadas sobrepostas compartilham o envio e cada operação é enviada uma vez', async () => {
  const { app, remote, service } = await setup();
  await Promise.all([service.sync(), service.sync(), service.sync({ pull: false })]);
  assert.equal(remote.calls.length, 1);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('cache novo recupera hábitos e check-ins do Firestore', async () => {
  const { app, remote, service } = await setup(async () => {});
  remote.habits.set('cloud', { ...fields, id: 'cloud', paused: false, archived: false, createdAt: '2026-12-01T12:00:00Z' });
  remote.checkIns.set('cloud:2026-12-26', { habitId: 'cloud', date: '2026-12-26', completed: true });
  await service.sync();
  const state = await app.db.getAppState();
  assert.equal(state.habits[0].id, 'cloud');
  assert.equal(state.checkIns[0].habitId, 'cloud');
});

test('alteração local feita durante uma leitura da nuvem é preservada e enviada em seguida', async () => {
  const { app, remote, service } = await setup();
  await service.sync();
  const gate = deferred();
  const entered = deferred();
  const fetch = remote.fetchState.bind(remote);
  let first = true;
  remote.fetchState = async () => {
    const snapshot = await fetch();
    if (first) { first = false; entered.resolve(); await gate.promise; }
    return snapshot;
  };
  const syncing = service.sync();
  await entered.promise;
  await app.db.updateHabit(await habitId(app.db), { ...fields, name: 'Alterado offline' });
  gate.resolve();
  await syncing;
  assert.equal((await app.db.getAppState()).habits[0].name, 'Alterado offline');
  assert.equal([...remote.habits.values()][0].name, 'Alterado offline');
});

test('migração envia registros locais antigos mesmo quando não há operações pendentes', async () => {
  const { app, remote, service } = await setup(async (db, indexedDB) => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
    await patchStoredState(indexedDB, state => { state.pendingOperations = []; });
  });
  await service.sync();
  assert.equal(remote.habits.size, 1);
  assert.equal(remote.checkIns.size, 1);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('desmarcar e excluir são transmitidos em ordem sem ressuscitar dados antigos', async () => {
  const { app, remote, service } = await setup(async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  });
  await service.sync();
  const id = await habitId(app.db);
  await app.db.toggleTodayCheckIn(id, false);
  await service.sync();
  assert.equal([...remote.checkIns.values()][0].completed, false);
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
  await app.db.removeHabit(id);
  await service.sync();
  assert.equal(remote.habits.size, 0);
  assert.equal(remote.checkIns.size, 0);
  assert.equal((await app.db.getAppState()).habits.length, 0);
});

test('salvar uma alteração não baixa todo o histórico novamente', async () => {
  const { app, remote, service } = await setup();
  await service.sync();
  const reads = remote.reads;
  await app.db.toggleTodayCheckIn(await habitId(app.db));
  await service.sync({ pull: false });
  assert.equal(remote.reads, reads);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('operação desconhecida interrompe a sincronização e permanece na fila', async () => {
  const { app, service } = await setup(async (db, indexedDB) => {
    await db.addHabit(fields);
    await patchStoredState(indexedDB, state => { state.pendingOperations[0].type = 'unknown'; });
  });
  await assert.rejects(service.sync(), /operação/i);
  assert.equal((await app.db.getAppState()).pendingOperations[0].type, 'unknown');
});
