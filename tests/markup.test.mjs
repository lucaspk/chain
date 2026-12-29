import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('botão de novo hábito no mobile possui texto visível', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const button = html.match(/<button\b[^>]*\bid="mobile-new-habit-button"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(button, 'O botão mobile deve existir.');
  const visibleText = button[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  assert.match(visibleText, /Novo hábito/);
});
