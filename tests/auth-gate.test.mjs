import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId } from './browser.mjs';

for (const [code, expected] of [
  ['auth/unauthorized-domain', /domínio.*não.*autorizado[\s\S]*Authentication[\s\S]*Domínios autorizados/i],
  ['auth/popup-blocked', /navegador.*bloqueou[\s\S]*pop-up/i],
  ['auth/network-request-failed', /conexão/i],
  ['auth/operation-not-allowed', /Google[\s\S]*habilitado[\s\S]*Firebase/i],
  ['auth/internal-error', /auth\/internal-error/],
]) {
  test(`falha ${code} informa a causa, mantém os dados bloqueados e permite tentar novamente`, async () => {
    const app = await browser({
      authUser: null,
      signInError: { code, message: 'Detalhes internos que não devem ser exibidos' },
      seed: db => db.addHabit(fields),
    });
    app.window.location = { hostname: 'lucaspk.github.io' };
    await app.document.querySelector('#login-button').fire('click');
    const message = app.document.querySelector('#auth-message').textContent;
    assert.match(message, expected);
    if (code === 'auth/unauthorized-domain') assert.match(message, /lucaspk\.github\.io/);
    assert.ok(!message.includes('Detalhes internos'));
    assert.equal(app.document.querySelector('#app-shell').hidden, true);
    assert.equal(app.document.querySelector('#login-button').disabled, false);
    assert.equal((await app.db.getAppState()).habits.length, 1);
    assert.equal(app.syncCalls.starts, 0);
  });
}

for (const authUser of [null, { email: 'outra@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }]) {
  test(`${authUser ? 'outra conta' : 'sem sessão'}: dados locais ficam ocultos e ações ficam bloqueadas`, async () => {
    const app = await browser({ authUser, seed: db => db.addHabit(fields) });
    const id = await habitId(app.db);
    assert.equal(app.document.querySelector('#app-shell').hidden, true);
    assert.equal(app.document.querySelector('#auth-screen').hidden, false);
    assert.ok(!app.html.includes('Ler'));
    await app.document.querySelector('#new-habit-button').fire('click');
    assert.equal(app.document.querySelector('#habit-dialog').open, false);
    await app.submit('Não permitido');
    await app.click('toggle', id);
    const state = await app.db.getAppState();
    assert.equal(state.habits.length, 1);
    assert.equal(state.checkIns.length, 0);
  });
}

test('login libera os hábitos locais; logout esconde dados e fecha o formulário sem excluir os hábitos', async () => {
  const app = await browser({ authUser: null, seed: db => db.addHabit(fields) });
  await app.document.querySelector('#login-button').fire('click');
  await app.settle();
  assert.equal(app.document.querySelector('#app-shell').hidden, false);
  assert.ok(app.html.includes('Ler'));
  await app.document.querySelector('#new-habit-button').fire('click');
  assert.equal(app.document.querySelector('#habit-dialog').open, true);
  await app.document.querySelector('#logout-button').fire('click');
  assert.equal(app.document.querySelector('#app-shell').hidden, true);
  assert.equal(app.document.querySelector('#habit-dialog').open, false);
  assert.equal(app.html, '');
  assert.equal((await app.db.getAppState()).habits.length, 1);
});
