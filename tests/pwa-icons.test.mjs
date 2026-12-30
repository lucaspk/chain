import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function assertPng(path, size) {
  const image = await readFile(new URL(`../${path}`, import.meta.url));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16), size);
  assert.equal(image.readUInt32BE(20), size);
}

test('iPhone recebe apple-touch-icon PNG de 180 pixels em vez de depender de fallback', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const link = html.match(/<link\b[^>]*rel="apple-touch-icon"[^>]*>/)?.[0];
  assert.ok(link, 'declarar ícone de instalação para iOS');
  const href = link.match(/href="([^"]+)"/)?.[1];
  assert.ok(href);
  await assertPng(href, 180);
});

test('manifest oferece ícones PNG de 192 e 512 pixels para instalação e recorte adaptável', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(icon => icon.sizes === `${size}x${size}` && icon.type === 'image/png');
    assert.ok(icon, `fornecer PNG de ${size}px`);
    await assertPng(icon.src, size);
  }
  assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.purpose?.split(' ').includes('maskable')));
});
