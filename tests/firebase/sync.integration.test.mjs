import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import * as sdk from 'firebase/firestore/lite';
import { browser, fields, habitId } from '../browser.mjs';
import { loadFirestoreModule, loadSyncModule } from '../sync-fixture.mjs';

let environment;
const apps = [];
const ownerClaims = { email: 'lucassdyas9@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
sdk.setLogLevel('silent');

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-chain',
    firestore: { host: '127.0.0.1', port: 8080, rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await Promise.all(apps.map(app => deleteApp(app))); await environment?.cleanup(); });

function client(uid, email = ownerClaims.email) {
  const app = initializeApp({ projectId: 'demo-chain', apiKey: 'emulator-only' }, crypto.randomUUID());
  apps.push(app);
  const db = sdk.getFirestore(app);
  sdk.connectFirestoreEmulator(db, '127.0.0.1', 8080, { mockUserToken: { sub: uid, ...ownerClaims, email } });
  return db;
}

async function fixture(seed = db => db.addHabit(fields), options = {}) {
  const uid = `sync-${crypto.randomUUID()}`;
  const db = client(uid, options.email);
  const app = await browser({ seed });
  const { createFirestoreStore } = await loadFirestoreModule();
  const remote = await createFirestoreStore({ sdk: options.sdk ?? sdk, db, uid });
  const module = await loadSyncModule(app.db);
  const service = module.createSyncService({ local: app.db, getStore: async () => remote });
  return { uid, db, app, remote, service, createFirestoreStore };
}

test('persistência real: outro cliente lê o hábito e o check-in confirmados pelo servidor', async () => {
  const { uid, app, service, createFirestoreStore } = await fixture(async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  });
  const id = await habitId(app.db);
  await service.sync();
  const verifier = client(uid);
  const habit = await sdk.getDoc(sdk.doc(verifier, `users/${uid}/habits/${id}`));
  const checkIn = await sdk.getDoc(sdk.doc(verifier, `users/${uid}/checkIns/${id}_2026-12-26`));
  assert.equal(habit.data().name, 'Ler');
  assert.ok(habit.data().updatedAt.toMillis() > 0);
  assert.equal(checkIn.data().completed, true);
  assert.equal(checkIn.data().date, '2026-12-26');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
  // Banco local novo: recuperar tudo exclusivamente a partir do Firestore.
  const fresh = await browser();
  const module = await loadSyncModule(fresh.db);
  const remote = await createFirestoreStore({ sdk, db: verifier, uid });
  await module.createSyncService({ local: fresh.db, getStore: async () => remote }).sync();
  const restored = await fresh.db.getAppState();
  assert.equal(restored.habits[0].id, id);
  assert.equal(restored.checkIns[0].habitId, id);
});

test('desmarcar persiste completed:false no mesmo documento e continua desmarcado após recarregar', async () => {
  const { uid, db, app, service } = await fixture(async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  });
  const id = await habitId(app.db);
  await service.sync();
  await app.db.toggleTodayCheckIn(id, false);
  await service.sync();
  const document = await sdk.getDoc(sdk.doc(db, `users/${uid}/checkIns/${id}_2026-12-26`));
  assert.equal(document.data().completed, false);
  assert.equal((await sdk.getDocs(sdk.collection(db, `users/${uid}/checkIns`))).size, 1);
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
});

test('reenvio após perda da confirmação não duplica documentos já gravados no servidor', async () => {
  let loseAck = true;
  const flakySdk = { ...sdk, async setDoc(...args) {
    await sdk.setDoc(...args);
    if (loseAck) { loseAck = false; throw new Error('Confirmação perdida'); }
  } };
  const { uid, db, app, service } = await fixture(undefined, { sdk: flakySdk });
  await assert.rejects(service.sync(), /Confirmação perdida/);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal((await sdk.getDocs(sdk.collection(db, `users/${uid}/habits`))).size, 1);
  await service.sync();
  assert.equal((await sdk.getDocs(sdk.collection(db, `users/${uid}/habits`))).size, 1);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('exclusão de centenas de check-ins retoma após falha parcial e preserva outros hábitos', async () => {
  let commits = 0;
  let fail = true;
  const flakySdk = { ...sdk, writeBatch(database) {
    const batch = sdk.writeBatch(database);
    const commit = batch.commit.bind(batch);
    batch.commit = async () => {
      if (++commits === 2 && fail) throw new Error('Exclusão interrompida');
      return commit();
    };
    return batch;
  } };
  const { uid, db, app, remote, service } = await fixture(async db => {
    await db.addHabit(fields);
    await db.addHabit({ ...fields, name: 'Manter' });
  }, { sdk: flakySdk });
  await service.sync();
  const [deleted, kept] = (await app.db.getAppState()).habits;
  for (let offset = 0; offset < 475; offset += 400) {
    const batch = sdk.writeBatch(db);
    for (let i = offset; i < Math.min(offset + 400, 475); i++) {
      const date = new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10);
      batch.set(sdk.doc(db, `users/${uid}/checkIns/${deleted.id}_${date}`), { habitId: deleted.id, date, completed: i % 2 === 0 });
    }
    await batch.commit();
  }
  await sdk.setDoc(sdk.doc(db, `users/${uid}/checkIns/${kept.id}_2026-12-26`), { habitId: kept.id, date: '2026-12-26', completed: true });
  await app.db.removeHabit(deleted.id);
  await assert.rejects(service.sync(), /Exclusão interrompida/);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal((await remote.fetchState()).habits.some(habit => habit.id === deleted.id), false);
  fail = false;
  await service.sync();
  assert.equal((await sdk.getDoc(sdk.doc(db, `users/${uid}/habits/${deleted.id}`))).exists(), false);
  const remaining = await sdk.getDocs(sdk.collection(db, `users/${uid}/checkIns`));
  assert.equal(remaining.size, 1);
  assert.equal(remaining.docs[0].data().habitId, kept.id);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('negação das regras nunca é tratada como gravação confirmada', async () => {
  const { app, service } = await fixture(undefined, { email: 'outra@gmail.com' });
  await assert.rejects(service.sync(), error => error.code === 'permission-denied');
  assert.equal((await app.db.getAppState()).pendingOperations.length, 1);
  assert.equal((await app.db.getAppState()).lastSyncedAt, undefined);
});

test('fluxo completo do app: salvar envia em background e um cache novo recupera os dados', async () => {
  const uid = `app-${crypto.randomUUID()}`;
  const db = client(uid);
  const { createFirestoreStore } = await loadFirestoreModule();
  const remote = await createFirestoreStore({ sdk, db, uid });
  const app = await browser({ remoteStore: remote });
  await app.submit('Persistido pelo app');
  await app.flushSync({ pull: false });
  const saved = await sdk.getDocs(sdk.collection(client(uid), `users/${uid}/habits`));
  assert.equal(saved.size, 1);
  assert.equal(saved.docs[0].data().name, 'Persistido pelo app');
  assert.match(app.document.querySelector('#sync-status').textContent, /salvo no Firestore/i);
  const fresh = await browser({ remoteStore: await createFirestoreStore({ sdk, db: client(uid), uid }) });
  await fresh.flushSync();
  assert.ok(fresh.html.includes('Persistido pelo app'));
  assert.equal((await fresh.db.getAppState()).habits.length, 1);
});
