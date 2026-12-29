import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = new URL('../', import.meta.url);

test('SDK versionado corresponde ao build das dependências instaladas pelo npm ci', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'chain-firebase-build-'));
  try {
    await cp(new URL('scripts/', root), join(directory, 'scripts'), { recursive: true });
    await mkdir(join(directory, 'vendor'));
    await symlink(fileURLToPath(new URL('node_modules/', root)), join(directory, 'node_modules'), 'dir');
    await run(process.execPath, [join(directory, 'scripts/build-firebase.mjs')], { cwd: directory });

    const generated = await readFile(join(directory, 'vendor/firebase-auth.js'), 'utf8');
    const committed = await readFile(new URL('vendor/firebase-auth.js', root), 'utf8');
    assert.ok(generated === committed,
      'SDK desatualizado: execute npm ci e npm run build:firebase, e versione vendor/firebase-auth.js.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
