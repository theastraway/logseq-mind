// Zip the files Logseq needs into logseq-mind-<version>.zip (top folder logseq-mind/).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync('.pkg', { recursive: true, force: true });
mkdirSync('.pkg/logseq-mind', { recursive: true });
for (const f of ['package.json', 'README.md', 'LICENSE', 'icon.png', 'dist']) {
  cpSync(f, `.pkg/logseq-mind/${f}`, { recursive: true });
}
const zip = `logseq-mind-${version}.zip`;
rmSync(zip, { force: true });
execFileSync('zip', ['-qr', `../${zip}`, 'logseq-mind'], { cwd: '.pkg', stdio: 'inherit' });
rmSync('.pkg', { recursive: true, force: true });
console.log(`wrote ${zip}`);
