import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId, patchStoredState } from './browser.mjs';

for (const initiallyDone of [false, true]) {
  test(`dois toques durante a gravação ${initiallyDone ? 'desmarcam' : 'marcam'} o check-in uma única vez`, async () => {
    const app = await browser({ seed: async db => {
      await db.addHabit(fields);
      if (initiallyDone) await db.toggleTodayCheckIn(await habitId(db));
    } });
    const id = await habitId(app.db);
    await Promise.all([app.click('toggle', id), app.click('toggle', id)]);
    assert.equal((await app.db.getAppState()).checkIns.length, initiallyDone ? 0 : 1);
  });
}

test('operações de hábitos diferentes podem acontecer ao mesmo tempo', async () => {
  const app = await browser({ seed: async db => {
    await db.addHabit(fields);
    await db.addHabit({ ...fields, name: 'Caminhar' });
  } });
  const { habits } = await app.db.getAppState();
  await Promise.all(habits.map(habit => app.click('toggle', habit.id)));
  assert.equal((await app.db.getAppState()).checkIns.length, 2);
});

for (const event of ['focus', 'visibilitychange']) {
  test(`retornar ao app no mesmo dia atualiza alterações de outra aba (${event})`, async () => {
    const app = await browser({ seed: db => db.addHabit(fields) });
    const id = await habitId(app.db);
    // Outra aba escreve no mesmo IndexedDB sem renderizar esta página.
    await app.db.toggleTodayCheckIn(id);
    await (event === 'focus' ? app.window : app.document).fire(event);
    await app.settle();
    assert.ok(app.html.includes('Desmarcar Ler'), 'A conclusão da outra aba deve aparecer.');
    assert.equal((await app.db.getAppState()).checkIns.length, 1);
    await app.db.toggleTodayCheckIn(id);
    await (event === 'focus' ? app.window : app.document).fire(event);
    await app.settle();
    assert.ok(app.html.includes('Marcar Ler'), 'A remoção da conclusão também deve aparecer.');
  });
}

for (const initiallyDone of [false, true]) {
  test(`clique numa tela desatualizada preserva a intenção de ${initiallyDone ? 'desmarcar' : 'marcar'} após alteração em outra aba`, async () => {
    const app = await browser({ seed: async db => {
      await db.addHabit(fields);
      if (initiallyDone) await db.toggleTodayCheckIn(await habitId(db));
    } });
    const id = await habitId(app.db);
    await app.db.toggleTodayCheckIn(id);
    const operationsBefore = (await app.db.getAppState()).pendingOperations.length;
    await app.click('toggle', id);
    const state = await app.db.getAppState();
    assert.equal(state.checkIns.length, initiallyDone ? 0 : 1);
    assert.equal(state.pendingOperations.length, operationsBefore);
  });
}

test('histórico permite acessar dias anteriores aos últimos 30 registros', async () => {
  const app = await browser({ now: '2026-12-31T12:00:00-03:00', seed: async (db, indexedDB) => {
    await db.addHabit(fields);
    const id = await habitId(db);
    await patchStoredState(indexedDB, state => {
      state.checkIns = Array.from({ length: 31 }, (_, i) => ({
        habitId: id, date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      }));
    });
  } });
  await app.navigate('history');
  assert.ok(app.html.includes('data-action="history-more"'), 'Deve haver uma forma de abrir os dias mais antigos.');
  await app.click('history-more');
  assert.equal((app.html.match(/class="history-day"/g) ?? []).length, 31);
  assert.ok(app.html.includes('1 de dezembro'));
  assert.ok(!app.html.includes('data-action="history-more"'));
});

test('um salvamento anterior não fecha nem apaga um novo rascunho', async () => {
  const app = await browser();
  const dialog = app.document.querySelector('#habit-dialog');
  await app.document.querySelector('#new-habit-button').fire('click');
  const saving = app.submit('Primeiro hábito');
  await app.document.querySelector('#close-dialog').fire('click');
  await app.document.querySelector('#new-habit-button').fire('click');
  app.form.elements.name.value = 'Novo rascunho';
  await saving;
  assert.equal(dialog.open, true);
  assert.equal(app.form.elements.name.value, 'Novo rascunho');
  await app.submit('Novo rascunho');
  assert.deepEqual(Array.from((await app.db.getAppState()).habits, habit => habit.name), ['Primeiro hábito', 'Novo rascunho']);
});

test('fechar pelo Escape também protege o próximo rascunho de um salvamento pendente', async () => {
  const app = await browser();
  const dialog = app.document.querySelector('#habit-dialog');
  await app.document.querySelector('#new-habit-button').fire('click');
  const saving = app.submit('Primeiro hábito');
  await dialog.fire('cancel');
  dialog.close(); // Ação padrão do navegador após o evento cancel.
  await app.document.querySelector('#new-habit-button').fire('click');
  app.form.elements.name.value = 'Rascunho após Escape';
  await saving;
  assert.equal(dialog.open, true);
  assert.equal(app.form.elements.name.value, 'Rascunho após Escape');
});

test('falha ao atualizar a tela depois de gravar informa que o hábito foi salvo', async () => {
  let storage;
  const app = await browser({ seed: async (_db, indexedDB) => { storage = indexedDB; } });
  const originalOpen = storage.open.bind(storage);
  let opens = 0;
  storage.open = (...args) => {
    if (++opens !== 2) return originalOpen(...args);
    const request = { error: new Error('Falha de leitura após gravação') };
    setImmediate(() => request.onerror());
    return request;
  };
  await app.submit();
  assert.equal((await app.db.getAppState()).habits.length, 1);
  const message = app.document.querySelector('#toast').textContent;
  assert.match(message, /Hábito salvo/);
  assert.match(message, /atualizar/);
  assert.doesNotMatch(message, /Não foi possível salvar/);
  assert.equal(app.form.querySelector('[type="submit"]').disabled, false);
});

test('salvar edição de um hábito excluído em outra aba informa o conflito e preserva o rascunho', async () => {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.click('edit', id);
  await app.db.removeHabit(id);
  await app.submit('Novo nome');
  assert.match(app.document.querySelector('#habit-form-message').textContent, /excluído/);
  assert.match(app.document.querySelector('#toast').textContent, /excluído/);
  assert.equal(app.document.querySelector('#habit-dialog').open, true);
  assert.equal(app.form.elements.name.value, 'Novo nome');
  const state = await app.db.getAppState();
  assert.equal(state.habits.length, 0);
  assert.equal(state.pendingOperations.filter(operation => operation.type === 'habit.update').length, 0);
});

test('o banco rejeita explicitamente uma edição quando o hábito já não existe', async () => {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.db.removeHabit(id);
  await assert.rejects(app.db.updateHabit(id, fields), error => error.code === 'HABIT_NOT_FOUND');
});
