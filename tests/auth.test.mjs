import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const allowedUser = {
  uid: 'owner', email: 'lucassdyas9@gmail.com', emailVerified: true,
  providerData: [{ providerId: 'google.com' }],
};

async function loadAuth() {
  const context = vm.createContext({});
  const config = new vm.SourceTextModule(await readFile(new URL('../firebase-config.js', import.meta.url), 'utf8'), { context });
  const auth = new vm.SourceTextModule(await readFile(new URL('../firebase-auth.js', import.meta.url), 'utf8'), { context });
  await auth.link(specifier => {
    assert.equal(specifier, './firebase-config.js');
    return config;
  });
  await auth.evaluate();
  return auth.namespace;
}

function sdkFixture(user = null) {
  let observer;
  const auth = { currentUser: user };
  const sdk = {
    initializeApp(config) { assert.equal(config.projectId, 'chain-90b8d'); return {}; },
    getAuth() { return auth; },
    GoogleAuthProvider: class { setCustomParameters() {} },
    onAuthStateChanged(_auth, callback) { observer = callback; return () => { observer = null; }; },
    async signInWithPopup() { return { user: auth.currentUser }; },
    signOutCalls: 0,
    async signOut() { sdk.signOutCalls++; auth.currentUser = null; if (observer) await observer(null); },
    async emit(nextUser) { auth.currentUser = nextUser; await observer(nextUser); },
  };
  return sdk;
}

test('configuração aponta para o projeto Firebase informado', async () => {
  const context = vm.createContext({});
  const config = new vm.SourceTextModule(await readFile(new URL('../firebase-config.js', import.meta.url), 'utf8'), { context });
  await config.link(() => {});
  await config.evaluate();
  assert.equal(config.namespace.getFirebaseConfig()?.projectId, 'chain-90b8d');
});

test('somente o e-mail permitido, verificado e vinculado ao Google é autorizado no app', async () => {
  const { isAllowedUser } = await loadAuth();
  assert.equal(isAllowedUser(allowedUser), true);
  for (const user of [null, { ...allowedUser, email: 'outra@gmail.com' }, { ...allowedUser, emailVerified: false }, { ...allowedUser, providerData: [{ providerId: 'password' }] }]) {
    assert.equal(isAllowedUser(user), false);
  }
});

test('sessão restaurada de outra conta é rejeitada e desconectada antes de liberar o app', async () => {
  const { createAuthService } = await loadAuth();
  const sdk = sdkFixture();
  const service = createAuthService(async () => sdk);
  const sessions = [];
  await service.observeSession((user, message) => sessions.push({ user, message }), error => { throw error; });
  await sdk.emit({ ...allowedUser, email: 'outra@gmail.com' });
  assert.equal(sdk.signOutCalls, 1);
  assert.ok(sessions.every(session => session.user === null));
  assert.match(sessions.at(-1).message, /não autorizada/i);
});

test('popup com outra conta falha e desconecta; o dono pode entrar', async () => {
  const { createAuthService } = await loadAuth();
  const sdk = sdkFixture({ ...allowedUser, email: 'outra@gmail.com' });
  const service = createAuthService(async () => sdk);
  await assert.rejects(service.signInWithGoogle(), error => error.code === 'auth/unauthorized-email');
  assert.equal(sdk.signOutCalls, 1);
  sdk.getAuth().currentUser = allowedUser;
  assert.equal((await service.signInWithGoogle()).uid, 'owner');
});

test('sessão válida é observada e logout revoga o acesso observado', async () => {
  const { createAuthService } = await loadAuth();
  const sdk = sdkFixture();
  const service = createAuthService(async () => sdk);
  const sessions = [];
  await service.observeSession(user => sessions.push(user), error => { throw error; });
  await sdk.emit(allowedUser);
  assert.equal(sessions.at(-1).uid, 'owner');
  await service.signOutAccount();
  assert.equal(sessions.at(-1), null);
});
