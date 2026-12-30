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

function memoryStorage() {
  const values = new Map();
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('sessão permitida deixa uma referência local para reabrir antes de carregar o SDK, sem gravar tokens', async () => {
  const { createAuthService } = await loadAuth();
  const storage = memoryStorage();
  const sdk = sdkFixture();
  const service = createAuthService(async () => sdk, storage);
  await service.observeSession(() => {}, error => { throw error; });
  await sdk.emit({ ...allowedUser, stsTokenManager: { accessToken: 'segredo' } });
  let sdkLoads = 0;
  const reopened = createAuthService(() => { sdkLoads++; return new Promise(() => {}); }, storage);
  assert.equal(reopened.readCachedSession()?.uid, 'owner');
  assert.equal(sdkLoads, 0);
  assert.ok(![...storage.values.values()].join('').includes('segredo'));
});

test('sessão nula ou conta recusada remove a referência e impede reabertura local posterior', async () => {
  const { createAuthService } = await loadAuth();
  for (const nextUser of [null, { ...allowedUser, email: 'outra@gmail.com' }]) {
    const storage = memoryStorage();
    const sdk = sdkFixture();
    const service = createAuthService(async () => sdk, storage);
    await service.observeSession(() => {}, error => { throw error; });
    await sdk.emit(allowedUser);
    assert.equal(service.readCachedSession()?.uid, 'owner');
    await sdk.emit(nextUser);
    assert.equal(service.readCachedSession(), null);
  }
});

test('sair apaga a referência antes de aguardar o SDK e uma notificação atrasada não reabre o app', async () => {
  const { createAuthService } = await loadAuth();
  const storage = memoryStorage();
  const sdk = sdkFixture();
  const service = createAuthService(async () => sdk, storage);
  const sessions = [];
  await service.observeSession(user => sessions.push(user), error => { throw error; });
  await sdk.emit(allowedUser);
  let finishSignOut;
  sdk.signOut = () => new Promise(resolve => { finishSignOut = resolve; });
  const signingOut = service.signOutAccount();
  assert.equal(service.readCachedSession(), null);
  await sdk.emit(allowedUser);
  assert.equal(sessions.at(-1), null);
  assert.equal(service.readCachedSession(), null);
  finishSignOut();
  await signingOut;
});

test('armazenamento local indisponível não impede observar nem usar uma sessão válida', async () => {
  const { createAuthService } = await loadAuth();
  const storage = new Proxy({}, { get() { throw new Error('Storage bloqueado'); } });
  const sdk = sdkFixture();
  const service = createAuthService(async () => sdk, storage);
  assert.equal(service.readCachedSession(), null);
  const sessions = [];
  await service.observeSession(user => sessions.push(user), error => { throw error; });
  await sdk.emit(allowedUser);
  assert.equal(sessions.at(-1).uid, 'owner');
  await service.signOutAccount();
  assert.equal(sessions.at(-1), null);
});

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
