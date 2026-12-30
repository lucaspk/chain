import { test, expect } from '@playwright/test';

const owner = {
  uid: 'owner', email: 'lucassdyas9@gmail.com', emailVerified: true,
  providerData: [{ providerId: 'google.com' }],
};

async function prepare(page, rememberSession) {
  await page.route('**/__seed__', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Seed</title>' }));
  await page.goto('/__seed__');
  await page.evaluate(async ({ owner, rememberSession }) => {
    const db = await import('/db.js');
    await db.addHabit({ name: 'Ler', icon: '📚', intentions: '', description: '' });
    if (rememberSession) {
      const { createAuthService } = await import('/firebase-auth.js');
      const service = createAuthService(async () => ({
        initializeApp() {}, getAuth() { return {}; },
        onAuthStateChanged(_auth, callback) { callback(owner); return () => {}; },
      }));
      await service.observeSession(() => {}, error => { throw error; });
    }
  }, { owner, rememberSession });
  await page.route('**/vendor/firebase-auth.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      await new Promise(resolve => { window.releaseFirebase = resolve; });
      export const initializeApp = () => ({});
      export const getAuth = () => ({});
      export function onAuthStateChanged(auth, callback) {
        window.emitSession = user => callback(user);
        return () => {};
      }
      export const signOut = async () => window.emitSession(null);
    `,
  }));
  await page.route('**/firebase-sync.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      export const startSync = () => { window.syncStarted = true; };
      export const stopSync = () => {};
      export const syncPendingChanges = () => {};
      export const requestBackgroundSync = () => {};
    `,
  }));
}

test('login permanece invisível durante restauração sem sessão anterior', async ({ page }) => {
  await prepare(page, false);
  await page.goto('/');
  await page.waitForFunction(() => typeof window.releaseFirebase === 'function');
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeHidden();
  await expect(page.locator('#app-shell')).toBeHidden();
  await page.evaluate(() => window.releaseFirebase());
  await page.waitForFunction(() => typeof window.emitSession === 'function');
  await page.evaluate(() => window.emitSession(null));
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
});

test('sessão anterior abre hábitos e aceita check-in com SDK ainda carregando', async ({ page }) => {
  await prepare(page, true);
  await page.goto('/');
  await expect(page.locator('#view-content')).toContainText('Ler');
  await expect(page.locator('#auth-screen')).toBeHidden();
  expect(await page.evaluate(() => window.syncStarted)).toBeFalsy();
  await page.locator('[data-action="toggle"]').click();
  const state = await page.evaluate(async () => (await import('/db.js')).getAppState());
  expect(state.checkIns).toHaveLength(1);
  expect(state.pendingOperations.some(op => op.type === 'checkIn.create')).toBeTruthy();
  await page.evaluate(() => window.releaseFirebase());
  await page.waitForFunction(() => typeof window.emitSession === 'function');
  await page.evaluate(owner => window.emitSession(owner), owner);
  await expect.poll(() => page.evaluate(() => window.syncStarted)).toBeTruthy();
  await page.evaluate(() => window.emitSession(null));
  await expect(page.locator('#app-shell')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
});
