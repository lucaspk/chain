import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields } from './browser.mjs';

test('sessão autorizada inicia sincronização e alterações locais solicitam envio', async () => {
  const app = await browser();
  assert.equal(app.syncCalls.starts, 1);
  await app.submit();
  assert.ok(app.syncCalls.requests >= 1);
  assert.match(app.document.querySelector('#sync-status').textContent, /Firestore/);
});

test('a interface distingue gravação local offline de confirmação do Firestore e permite tentar novamente', async () => {
  const app = await browser();
  await app.emitSyncStatus({ phase: 'offline', pendingCount: 1 });
  assert.match(app.document.querySelector('#sync-status').textContent, /dispositivo/);
  assert.match(app.document.querySelector('#sync-status').textContent, /conexão/);
  await app.emitSyncStatus({ phase: 'error', pendingCount: 1 });
  assert.equal(app.document.querySelector('#sync-retry').hidden, false);
  await app.document.querySelector('#sync-retry').fire('click');
  assert.equal(app.syncCalls.manual, 1);
  await app.emitSyncStatus({ phase: 'synced', pendingCount: 0 });
  assert.match(app.document.querySelector('#sync-status').textContent, /salvo no Firestore/i);
  assert.equal(app.document.querySelector('#sync-retry').hidden, true);
});

test('dados restaurados da nuvem aparecem na tela após a sincronização', async () => {
  const app = await browser();
  await app.db.mergeRemoteState({ habits: [{ ...fields, id: 'cloud', createdAt: '2026-12-01T12:00:00Z' }], checkIns: [] });
  await app.emitSyncStatus({ phase: 'synced', pendingCount: 0 });
  assert.ok(app.html.includes('Ler'));
});

test('sem login não há sincronização; sair desliga o serviço', async () => {
  const app = await browser({ authUser: null });
  assert.equal(app.syncCalls.starts, 0);
  await app.document.querySelector('#login-button').fire('click');
  assert.equal(app.syncCalls.starts, 1);
  const stops = app.syncCalls.stops;
  await app.document.querySelector('#logout-button').fire('click');
  assert.ok(app.syncCalls.stops > stops);
});
