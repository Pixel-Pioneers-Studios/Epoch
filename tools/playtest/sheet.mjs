/**
 * Contact sheets: many playtest pictures in one image, so judging a run takes a few looks instead of dozens.
 *
 *   node tools/playtest/sheet.mjs                 scenarios with a failed check, a watcher issue or a crash
 *   node tools/playtest/sheet.mjs fire nightfall  scenarios whose name contains one of these, plus those above
 *   node tools/playtest/sheet.mjs --all           every scenario
 *
 * Reads playtest-out/latest/report.json, writes playtest-out/latest/sheet-NN.jpg and prints what is where.
 * Filmstrips keep their full width, one per row; screenshots go two to a row. Needs ffmpeg.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'playtest-out', 'latest');
const args = process.argv.slice(2);
const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
const isBad = (r) => r.error || r.checks.some((c) => !c.pass) || r.watch?.issues?.length;
const picked = report.filter((r) => args.includes('--all') || isBad(r) || args.some((a) => r.file.includes(a)));

const size = (f) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
  '-of', 'csv=p=0', join(dir, f)], { encoding: 'utf8' }).trim().split(',').map(Number);

for (const f of readdirSync(dir)) if (/^sheet-\d+\.jpg$/.test(f)) rmSync(join(dir, f));

const W = 1568, H = 440;
const rows = [];
let half = null;
for (const im of picked.flatMap((r) => r.images)) {
  if (!existsSync(join(dir, im.file))) continue;
  const [w, h] = size(im.file);
  if (w / h > 2.2) rows.push([im]);
  else if (half) { half.push(im); half = null; }
  else rows.push(half = [im]);
}

for (let i = 0, n = 1; i < rows.length; i += 3, n++) {
  const part = rows.slice(i, i + 3);
  const inputs = [], graph = [];
  part.forEach((row, y) => {
    const cw = W / row.length;
    row.forEach((im, x) => {
      graph.push(`[${inputs.length / 2}:v]scale=${cw}:${H}:force_original_aspect_ratio=decrease,pad=${cw}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1[c${y}${x}]`);
      inputs.push('-i', join(dir, im.file));
    });
    graph.push(row.length > 1 ? `[c${y}0][c${y}1]hstack[r${y}]` : `[c${y}0]null[r${y}]`);
  });
  graph.push(part.length > 1 ? `${part.map((_, y) => `[r${y}]`).join('')}vstack=inputs=${part.length}[out]` : '[r0]null[out]');
  const out = join(dir, `sheet-${String(n).padStart(2, '0')}.jpg`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '3', out]);
  console.log(out);
  part.forEach((row, y) => row.forEach((im, x) => console.log(`  row ${y + 1}${row.length > 1 ? (x ? ' right' : ' left') : ''}: ${im.file}: ${im.caption}`)));
}
const skipped = report.filter((r) => !picked.includes(r) && r.images.length).map((r) => r.file);
if (!rows.length) console.log('No pictures to show.');
if (skipped.length) console.log(`Not on a sheet (all checks passed): ${skipped.join(', ')}`);
