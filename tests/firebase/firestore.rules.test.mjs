import { readFile } from 'node:fs/promises';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, setLogLevel } from 'firebase/firestore';

setLogLevel('silent');
let environment;
const owner = {
  email: 'lucassdyas9@gmail.com', email_verified: true,
  firebase: { sign_in_provider: 'google.com' },
};

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-chain',
    firestore: {
      host: '127.0.0.1', port: 8080,
      rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
    },
  });
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/owner/habits/existing'), { name: 'Ler' });
    await setDoc(doc(db, 'users/other/habits/existing'), { name: 'Outro' });
  });
});
after(async () => { await environment?.cleanup(); });

test('o dono com Google e e-mail verificado pode ler, listar, criar, editar e excluir seus dados', async () => {
  const db = environment.authenticatedContext('owner', owner).firestore();
  await assertSucceeds(getDoc(doc(db, 'users/owner/habits/existing')));
  await assertSucceeds(getDocs(collection(db, 'users/owner/habits')));
  const habit = doc(db, 'users/owner/habits/new');
  await assertSucceeds(setDoc(habit, { name: 'Caminhar' }));
  await assertSucceeds(updateDoc(habit, { name: 'Caminhar mais' }));
  await assertSucceeds(deleteDoc(habit));
  const checkIn = doc(db, 'users/owner/checkIns/habit-2026-12-29');
  await assertSucceeds(setDoc(checkIn, { habitId: 'existing', date: '2026-12-29' }));
  await assertSucceeds(getDoc(checkIn));
  await assertSucceeds(deleteDoc(checkIn));
});

const denied = [
  ['sem login', null],
  ['outro e-mail', { ...owner, email: 'outra@gmail.com' }],
  ['e-mail parecido', { ...owner, email: 'lucassdyas9+outra@gmail.com' }],
  ['e-mail não verificado', { ...owner, email_verified: false }],
  ['login por senha', { ...owner, firebase: { sign_in_provider: 'password' } }],
  ['login customizado', { ...owner, firebase: { sign_in_provider: 'custom' } }],
  ['sem dados do e-mail', { firebase: { sign_in_provider: 'google.com' } }],
];
for (const [name, token] of denied) {
  test(`${name}: nenhum acesso de leitura ou escrita`, async () => {
    const context = token ? environment.authenticatedContext('owner', token) : environment.unauthenticatedContext();
    const db = context.firestore();
    const existing = doc(db, 'users/owner/habits/existing');
    await assertFails(getDoc(existing));
    await assertFails(getDocs(collection(db, 'users/owner/habits')));
    await assertFails(setDoc(doc(db, 'users/owner/habits/forbidden'), { name: 'Não' }));
    await assertFails(updateDoc(existing, { name: 'Não' }));
    await assertFails(deleteDoc(existing));
    await assertFails(setDoc(doc(db, 'users/owner/checkIns/forbidden'), { habitId: 'existing', date: '2026-12-29' }));
  });
}

test('mesmo o dono não acessa o namespace de outro UID', async () => {
  const db = environment.authenticatedContext('owner', owner).firestore();
  const foreign = doc(db, 'users/other/habits/existing');
  await assertFails(getDoc(foreign));
  await assertFails(setDoc(foreign, { name: 'Não' }));
  await assertFails(deleteDoc(foreign));
});

test('caminhos fora de users/{uid} permanecem bloqueados inclusive para o dono', async () => {
  const db = environment.authenticatedContext('owner', owner).firestore();
  await assertFails(setDoc(doc(db, 'habits/global'), { name: 'Não' }));
  await assertFails(getDoc(doc(db, 'admin/private')));
  await assertFails(getDocs(collection(db, 'users')));
});
