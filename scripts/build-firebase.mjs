import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';

const output = new URL('../vendor/firebase-auth.js', import.meta.url);
const result = await build({
  entryPoints: [new URL('./firebase-sdk-entry.js', import.meta.url).pathname],
  bundle: true, format: 'esm', minify: true, legalComments: 'eof',
  outfile: output.pathname, write: false,
});
const source = result.outputFiles[0].text;
const licenseStart = source.indexOf('/*! Bundled license information:');
// Normalize only generated license comments; leave executable code untouched.
const normalized = licenseStart < 0 ? source
  : source.slice(0, licenseStart) + source.slice(licenseStart).replace(/[\t ]+$/gm, '');
await writeFile(output, normalized);
