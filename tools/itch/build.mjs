// The itch.io build: the same game with relative paths (itch serves it from a nested folder on its own domain, not at
// /Epoch/), built into dist-itch/ and zipped to release/epoch-html5.zip with index.html at the zip's root.
// Fails if the build breaks itch's limits for an HTML5 upload (as remembered, not checked online): at most 1,000 files,
// 200 MB a file, 500 MB unzipped.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const out = join(root, 'dist-itch'), zipDir = join(root, 'release'), zip = join(zipDir, 'epoch-html5.zip');
const LIMITS = { files: 1000, file: 200e6, total: 500e6 };

execFileSync('npx', ['tsc'], { cwd: root, stdio: 'inherit' });
execFileSync('npx', ['vite', 'build', '--base=./', '--outDir', out, '--emptyOutDir'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production', EPOCH_ITCH: '1' }, // not development, when called from the playtest harness's dev server
});

const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push([relative(out, p), statSync(p).size]); } };
walk(out);
if (!files.some(([f]) => f === 'index.html')) throw new Error('dist-itch has no index.html');

mkdirSync(zipDir, { recursive: true });
rmSync(zip, { force: true });
execFileSync('zip', ['-q', '-r', '-X', zip, '.'], { cwd: out });

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const total = files.reduce((s, [, n]) => s + n, 0);
console.log(`\n${relative(root, zip)}: ${mb(statSync(zip).size)} zipped, ${mb(total)} unzipped, ${files.length} files`);
console.log('Biggest files:');
for (const [f, n] of [...files].sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`  ${mb(n).padStart(8)}  ${f}`);

const broken = [];
if (files.length > LIMITS.files) broken.push(`${files.length} files (itch allows ${LIMITS.files})`);
for (const [f, n] of files) if (n > LIMITS.file) broken.push(`${f} is ${mb(n)} (itch allows ${mb(LIMITS.file)} a file)`);
if (total > LIMITS.total) broken.push(`${mb(total)} unzipped (itch allows ${mb(LIMITS.total)})`);
if (broken.length) { console.error(`\nToo big for itch:\n  ${broken.join('\n  ')}`); process.exit(1); }
