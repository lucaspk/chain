import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId } from './browser.mjs';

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
