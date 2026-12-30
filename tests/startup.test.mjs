import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browser, fields, habitId } from './browser.mjs';
import { remoteFixture } from './sync-fixture.mjs';

const cachedSession = { uid: 'owner', email: 'lucassdyas9@gmail.com' };

test('reabrir com sessão anterior mostra hábitos e aceita check-in antes da restauração do Firebase', async () => {
  const app = await browser({ cachedSession, deferAuth: true, seed: db => db.addHabit(fields) });
  assert.equal(app.document.querySelector('#auth-screen').hidden, true);
  assert.equal(app.document.querySelector('#app-shell').hidden, false);
  assert.ok(app.html.includes('Ler'));
  assert.equal(app.syncCalls.starts, 0, 'sessão local não autoriza tráfego com o Firestore');
  await app.click('toggle', await habitId(app.db));
  const state = await app.db.getAppState();
  assert.equal(state.checkIns.length, 1);
  assert.ok(state.pendingOperations.some(op => op.type === 'checkIn.create'));
  await app.emitSession({ ...cachedSession, emailVerified: true, providerData: [{ providerId: 'google.com' }] });
  assert.equal(app.syncCalls.starts, 1);
  assert.ok(app.html.includes('Ler'));
});

test('sincronizador real preserva check-in feito durante restauração e só envia após confirmar sessão', async () => {
  const remoteStore = remoteFixture();
  const app = await browser({ cachedSession, deferAuth: true, remoteStore, seed: db => db.addHabit(fields) });
  await app.click('toggle', await habitId(app.db));
  await app.settle();
  assert.equal(remoteStore.calls.length, 0);
  assert.equal(remoteStore.reads, 0);
  await app.emitSession({ ...cachedSession, emailVerified: true, providerData: [{ providerId: 'google.com' }] });
  await app.flushSync();
  assert.equal(remoteStore.habits.size, 1);
  assert.equal(remoteStore.checkIns.size, 1);
  assert.equal((await app.db.getAppState()).pendingOperations.length, 0);
});

test('sem sessão anterior aguarda restauração sem piscar o botão de login e sem exibir dados', async () => {
  const app = await browser({ authUser: null, deferAuth: true, seed: db => db.addHabit(fields) });
  assert.equal(app.document.querySelector('#login-button').hidden, true);
  assert.equal(app.document.querySelector('#app-shell').hidden, true);
  assert.ok(!app.html.includes('Ler'));
  await app.emitSession(null);
  assert.equal(app.document.querySelector('#login-button').hidden, false);
  assert.equal(app.document.querySelector('#login-button').disabled, false);
});

test('confirmação de sessão encerrada esconde imediatamente a prévia local e bloqueia alterações', async () => {
  const app = await browser({ cachedSession, deferAuth: true, seed: db => db.addHabit(fields) });
  assert.ok(app.html.includes('Ler'));
  await app.emitSession(null);
  assert.equal(app.document.querySelector('#app-shell').hidden, true);
  assert.equal(app.html, '');
  await app.click('toggle', await habitId(app.db));
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
  assert.equal(app.syncCalls.starts, 0);
});

test('falha de rede ao confirmar sessão mantém hábitos e fila locais disponíveis', async () => {
  const app = await browser({ cachedSession, deferAuth: true, seed: db => db.addHabit(fields) });
  await app.emitAuthError({ code: 'auth/network-request-failed' });
  assert.equal(app.document.querySelector('#app-shell').hidden, false);
  assert.ok(app.html.includes('Ler'));
  assert.match(app.document.querySelector('#sync-status').textContent, /dispositivo/i);
  assert.equal(app.syncCalls.starts, 0);
});

test('retorno da conexão retoma confirmação de sessão que falhou sem exigir novo login', async () => {
  const app = await browser({ cachedSession, deferAuth: true, seed: db => db.addHabit(fields) });
  await app.emitAuthError({ code: 'auth/network-request-failed' });
  const before = app.authCalls.observations;
  await app.window.fire('online');
  assert.equal(app.authCalls.observations, before + 1);
  assert.ok(app.html.includes('Ler'));
  assert.equal(app.syncCalls.starts, 0);
  await app.emitSession({ ...cachedSession, emailVerified: true, providerData: [{ providerId: 'google.com' }] });
  assert.equal(app.syncCalls.starts, 1);
});

test('sair durante restauração não permite que uma sessão atrasada reabra os hábitos', async () => {
  const app = await browser({ cachedSession, deferAuth: true, seed: db => db.addHabit(fields) });
  await app.document.querySelector('#logout-button').fire('click');
  await app.emitSession({ ...cachedSession, emailVerified: true, providerData: [{ providerId: 'google.com' }] });
  assert.equal(app.document.querySelector('#app-shell').hidden, true);
  assert.equal(app.html, '');
  assert.equal(app.syncCalls.starts, 0);
});

test('primeira pintura não depende de folhas de estilo ou fontes de terceiros', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const stylesheetLinks = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(match => match[0]);
  assert.ok(stylesheetLinks.length > 0);
  assert.ok(stylesheetLinks.every(tag => !/href="(?:https?:)?\/\//.test(tag)), 'CSS externo bloqueia a primeira pintura mesmo com o app em cache');
});
