import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, fields, habitId, patchStoredState } from './browser.mjs';

test('atualiza a tela à meia-noite sem alterar o check-in do dia anterior', async () => {
  const app = await browser({ now: '2026-12-26T23:59:00-03:00', seed: async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  } });
  assert.match(app.html, /Desmarcar Ler/);
  await app.advance(60_000);
  assert.match(app.document.querySelector('#page-subtitle').textContent, /27 de dezembro/);
  assert.match(app.html, /Marcar Ler/);
  assert.equal((await app.db.getAppState()).checkIns[0].date, '2026-12-26');
});

for (const event of ['focus', 'visibilitychange']) {
  test(`atualiza a data ao retornar ao app (${event})`, async () => {
    const app = await browser({ now: '2026-12-26T23:59:00-03:00', seed: db => db.addHabit(fields) });
    app.setNow('2026-12-27T09:00:00-03:00');
    await (event === 'focus' ? app.window : app.document).fire(event);
    await app.settle();
    assert.match(app.document.querySelector('#page-subtitle').textContent, /27 de dezembro/);
  });
}

test('um botão de ontem não registra check-in em outro dia antes de atualizar a tela', async () => {
  const app = await browser({ now: '2026-12-26T23:59:00-03:00', seed: async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  } });
  app.setNow('2026-12-27T00:01:00-03:00');
  await app.click('toggle', await habitId(app.db));
  assert.equal((await app.db.getAppState()).checkIns.length, 1);
  assert.match(app.html, /Marcar Ler/);
});

test('dois envios simultâneos criam apenas um hábito', async () => {
  const app = await browser();
  await Promise.all([app.submit(), app.submit()]);
  assert.equal((await app.db.getAppState()).habits.length, 1);
});

test('salvar desabilita o botão durante a gravação e o libera após uma falha', async () => {
  const app = await browser();
  const button = app.form.querySelector('[type="submit"]');
  app.failNextOpen();
  const saving = app.submit();
  assert.equal(button.disabled, true);
  await saving;
  assert.equal(button.disabled, false);
  assert.match(app.document.querySelector('#toast').textContent, /Não foi possível salvar/);
  await app.submit();
  assert.equal((await app.db.getAppState()).habits.length, 1);
  assert.equal(button.disabled, false);
});

for (const kind of ['pausa', 'arquivo']) {
  test(`retomar após ${kind} ontem não exibe aviso de falta`, async () => {
    const app = await browser({ now: '2026-12-24T12:00:00-03:00', seed: db => db.addHabit(fields) });
    const id = await habitId(app.db);
    app.setNow('2026-12-25T12:00:00-03:00');
    if (kind === 'pausa') await app.db.toggleHabitPaused(id);
    else await app.db.archiveHabit(id);
    app.setNow('2026-12-26T12:00:00-03:00');
    await app.click(kind === 'pausa' ? 'pause' : 'restore-one', id);
    assert.doesNotMatch(app.html, /Ontem escapou/);
    // Após um dia ativo sem check-in, o aviso volta a ser válido.
    app.setNow('2026-12-28T12:00:00-03:00');
    await app.click('actions', id);
    await app.click('actions', id);
    assert.match(app.html, /Ontem escapou/);
  });
}

test('pausar e retomar hoje não apaga uma falta real de ontem', async () => {
  const app = await browser({ now: '2026-12-25T12:00:00-03:00', seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  app.setNow('2026-12-26T12:00:00-03:00');
  await app.click('pause', id);
  await app.click('pause', id);
  assert.match(app.html, /Ontem escapou/);
});

test('um período anterior de pausa ontem continua válido após outra pausa hoje', async () => {
  const app = await browser({ now: '2026-12-24T12:00:00-03:00', seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  app.setNow('2026-12-25T12:00:00-03:00');
  await app.db.toggleHabitPaused(id);
  app.setNow('2026-12-26T08:00:00-03:00');
  await app.click('pause', id);
  await app.click('pause', id);
  await app.click('pause', id);
  assert.doesNotMatch(app.html, /Ontem escapou/);
});

test('arquivar durante uma pausa mantém o período inativo até desarquivar', async () => {
  const app = await browser({ now: '2026-12-24T12:00:00-03:00', seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.db.toggleHabitPaused(id);
  app.setNow('2026-12-25T12:00:00-03:00');
  await app.db.archiveHabit(id);
  app.setNow('2026-12-26T12:00:00-03:00');
  await app.click('restore-one', id);
  assert.doesNotMatch(app.html, /Ontem escapou/);
});

test('retomar à meia-noite de ontem permite cobrar o dia inteiro em atividade', async () => {
  const app = await browser({ now: '2026-12-24T12:00:00-03:00', seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.db.toggleHabitPaused(id);
  app.setNow('2026-12-25T00:00:00-03:00');
  await app.db.toggleHabitPaused(id);
  app.setNow('2026-12-26T12:00:00-03:00');
  await app.click('actions', id);
  await app.click('actions', id);
  assert.match(app.html, /Ontem escapou/);
});

for (const kind of ['paused', 'archived']) {
  test(`hábito antigo ${kind}, sem histórico de inatividade, pode ser retomado sem aviso indevido`, async () => {
    const app = await browser({ now: '2026-12-24T12:00:00-03:00', seed: async (db, indexedDB) => {
      await db.addHabit(fields);
      await patchStoredState(indexedDB, state => { state.habits[0][kind] = true; });
    } });
    app.setNow('2026-12-26T12:00:00-03:00');
    await app.click(kind === 'paused' ? 'pause' : 'restore-one', await habitId(app.db));
    assert.equal(app.html.includes('Ontem escapou'), false);
  });
}

test('hábito criado hoje não recebe aviso e o check-in pode ser marcado e desmarcado', async () => {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  assert.doesNotMatch(app.html, /Ontem escapou/);
  await app.click('toggle', id);
  assert.match(app.html, /Desmarcar Ler/);
  assert.equal((await app.db.getAppState()).checkIns.length, 1);
  await app.click('toggle', id);
  assert.match(app.html, /Marcar Ler/);
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
});

test('criação no dia local anterior, mesmo com data UTC de hoje, permite aviso', async () => {
  const app = await browser({ now: '2026-12-26T01:00:00Z', seed: db => db.addHabit(fields) });
  app.setNow('2026-12-26T12:00:00-03:00');
  const id = await habitId(app.db);
  await app.click('actions', id);
  await app.click('actions', id);
  assert.match(app.html, /Ontem escapou/);
});

test('conclusão ontem mantém a sequência e suprime o aviso', async () => {
  const app = await browser({ now: '2026-12-25T12:00:00-03:00', seed: async db => {
    await db.addHabit(fields);
    await db.toggleTodayCheckIn(await habitId(db));
  } });
  app.setNow('2026-12-26T12:00:00-03:00');
  const id = await habitId(app.db);
  await app.click('actions', id);
  await app.click('actions', id);
  assert.doesNotMatch(app.html, /Ontem escapou/);
  assert.match(app.html, /aria-label="1 dias consecutivos"/);
  await app.click('toggle', id);
  assert.match(app.html, /aria-label="2 dias consecutivos"/);
});

test('pausados e arquivados não recebem check-in; excluir remove os registros', async () => {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.db.toggleHabitPaused(id);
  await app.db.toggleTodayCheckIn(id);
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
  await app.db.archiveHabit(id);
  await app.db.toggleTodayCheckIn(id);
  assert.equal((await app.db.getAppState()).checkIns.length, 0);
  await app.db.restoreArchivedHabit(id);
  await app.db.toggleTodayCheckIn(id);
  await app.db.removeHabit(id);
  const state = await app.db.getAppState();
  assert.equal(state.habits.length, 0);
  assert.equal(state.checkIns.length, 0);
});

test('operações pendentes preservam os dados originais após editar e retomar um hábito', async () => {
  const app = await browser({ seed: db => db.addHabit(fields) });
  const id = await habitId(app.db);
  await app.db.updateHabit(id, { ...fields, name: 'Ler mais' });
  await app.db.toggleHabitPaused(id);
  app.setNow('2026-12-27T12:00:00-03:00');
  await app.db.toggleHabitPaused(id);
  const { pendingOperations } = await app.db.getAppState();
  assert.equal(pendingOperations[0].payload.name, 'Ler');
  const pauseOperation = pendingOperations.find(operation => operation.payload.paused);
  assert.equal(pauseOperation.payload.inactivePeriods[0].end, null);
});
