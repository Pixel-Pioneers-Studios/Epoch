// The CrazyGames build: the itch build (tools/itch/build.mjs) with EPOCH_CRAZY=1, which drops the links to itch and
// GitHub and raises text under 11 px (src/menu.ts, vite.config.ts). Built into dist-crazygames/ and zipped to
// release/epoch-crazygames.zip with index.html at the zip's root. Fails past CrazyGames' limits (release/crazygames/
// REQUIREMENTS.md): 1,500 files, 250 MB a file, and 50 MB in all, since without the SDK all of it is the initial
// download. Also fails if the HTML or JS still names itch.io or GitHub, or loads anything from an absolute http URL.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const out = join(root, 'dist-crazygames'), zipDir = join(root, 'release'), zip = join(zipDir, 'epoch-crazygames.zip');
const LIMITS = { files: 1500, file: 250e6, total: 50e6 }; // without the SDK the whole build counts as the initial download

execFileSync('npx', ['tsc'], { cwd: root, stdio: 'inherit' });
execFileSync('npx', ['vite', 'build', '--base=./', '--outDir', out, '--emptyOutDir'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production', EPOCH_CRAZY: '1', EPOCH_ITCH: '' }, // not development, when called from the playtest harness's dev server
});

const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push([relative(out, p), statSync(p).size]); } };
walk(out);
if (!files.some(([f]) => f === 'index.html')) throw new Error('dist-crazygames has no index.html');

mkdirSync(zipDir, { recursive: true });
rmSync(zip, { force: true });
execFileSync('zip', ['-q', '-r', '-X', zip, '.'], { cwd: out });

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const total = files.reduce((s, [, n]) => s + n, 0);
console.log(`\n${relative(root, zip)}: ${mb(statSync(zip).size)} zipped, ${mb(total)} unzipped, ${files.length} files`);
console.log('Biggest files:');
for (const [f, n] of [...files].sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`  ${mb(n).padStart(8)}  ${f}`);

const broken = [];
if (files.length > LIMITS.files) broken.push(`${files.length} files (CrazyGames allows ${LIMITS.files})`);
for (const [f, n] of files) if (n > LIMITS.file) broken.push(`${f} is ${mb(n)} (CrazyGames allows ${mb(LIMITS.file)} a file)`);
if (total > LIMITS.total) broken.push(`${mb(total)} unzipped (CrazyGames allows ${mb(LIMITS.total)})`);
if (broken.length) { console.error(`\nToo big for CrazyGames:\n  ${broken.join('\n  ')}`); process.exit(1); }

// Another portal's name or a link off the site fails QA. Absolute URLs that are only XML namespaces are harmless.
const named = [];
for (const [f] of files) {
  if (!/\.(html|js|css|json)$/.test(f)) continue;
  const text = readFileSync(join(out, f), 'utf8');
  for (const m of text.matchAll(/itch\.io|github\.(com|io)|https?:\/\/[^\s"'`)<>]+/gi)) {
    if (/^https?:\/\/www\.w3\.org\//i.test(m[0])) continue;
    named.push(`${f}: ${text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ')}`);
  }
}
if (named.length) { console.error(`\nNames another site:\n  ${named.slice(0, 20).join('\n  ')}`); process.exit(1); }
