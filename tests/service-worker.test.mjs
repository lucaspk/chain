import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

test('shell e fontes instalados abrem pelo cache com rede indisponível', async () => {
  const origin = 'https://lucaspk.github.io';
  const base = `${origin}/chain/`;
  const listeners = new Map();
  const saved = new Map();
  let networkRequests = 0;
  const cache = {
    async addAll(paths) {
      for (const path of paths) {
        const url = new URL(path, base).href;
        const file = new URL(path === './' ? '../index.html' : `../${path}`, import.meta.url);
        saved.set(url, new Response(await readFile(file)));
      }
    },
  };
  const context = vm.createContext({
    URL,
    self: {
      location: { origin },
      addEventListener: (name, callback) => listeners.set(name, callback),
      skipWaiting() {},
    },
    caches: {
      open: async () => cache,
      match: async request => saved.get(request.url)?.clone(),
    },
    fetch() { networkRequests++; throw new Error('Sem rede'); },
  });
  vm.runInContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'), context);
  let installing;
  listeners.get('install')({ waitUntil(promise) { installing = promise; } });
  await installing;
  for (const path of ['./', './app.js', './db.js', './firebase-auth.js', './vendor/firebase-auth.js', './styles.css', './fonts/figtree-latin.woff2', './fonts/figtree-latin-ext.woff2', './apple-touch-icon.png', './icon-192.png', './icon-512.png']) {
    let responding;
    listeners.get('fetch')({
      request: new Request(new URL(path, base)),
      respondWith(promise) { responding = promise; },
    });
    const response = await responding;
    assert.ok(response?.ok, `${path} deve abrir offline`);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
  assert.equal(networkRequests, 0, 'não aguardar nem iniciar rede para um recurso já disponível');
});
