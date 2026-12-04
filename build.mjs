// Bundle src/main.ts to dist/index.js and write the dist/index.html Logseq loads.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  outfile: 'dist/index.js',
  logLevel: 'info',
});
writeFileSync(
  'dist/index.html',
  '<!doctype html>\n<html><head><meta charset="utf-8"><title>MIND</title></head><body><div id="app"></div><script src="./index.js"></script></body></html>\n',
);
