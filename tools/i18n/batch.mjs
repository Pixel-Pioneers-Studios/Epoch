/**
 * Translating in batches.
 *   node tools/i18n/batch.mjs es a.ts b.ts          prints what those files still lack in Spanish, one JSON string a line
 *   node tools/i18n/batch.mjs es a.ts b.ts < lines  the same number of lines back, in the same order: checked, then added to es.json
 *   ... --first=200                                 only the first 200 of what is missing (the same number both times)
 *   node tools/i18n/batch.mjs es --check            checks the whole of es.json
 */
import fs from 'node:fs';
const [lang, ...rest] = process.argv.slice(2), here = (f) => new URL('./' + f, import.meta.url);
const read = (f) => fs.existsSync(here(f)) ? JSON.parse(fs.readFileSync(here(f), 'utf8')) : {};
const cat = read('catalog.json'), tr = read(`${lang}.json`);
/** Same values and same markup as the English, or it does not go in. */
export function wrong(en, t) {
  const vals = (s) => [...new Set([...s.replace(/\{\{/g, '').matchAll(/\{(\d+)/g)].map((m) => m[1]))].sort().join();
  const tags = (s) => (s.match(/<\/?[a-z][^>]*>/g) ?? []).sort().join('');
  if (typeof t !== 'string' || !t.trim()) return 'empty';
  if (vals(en) !== vals(t)) return `values ${vals(en)} / ${vals(t)}`;
  if (tags(en) !== tags(t)) return `tags ${tags(en)} / ${tags(t)}`;
  if (en.includes('%n') < t.includes('%n')) return '%n that the English does not have';
  if (/^\s/.test(en) !== /^\s/.test(t) || /\s$/.test(en) !== /\s$/.test(t)) return 'space at an end';
  return '';
}
if (rest.includes('--check')) {
  let bad = 0; for (const [k, t] of Object.entries(tr)) { const w = wrong(k, t); if (w) { bad++; console.log('✗', w, JSON.stringify(k).slice(0, 120)); } }
  console.log(`${lang}: ${Object.keys(cat).filter((k) => k in tr).length} of ${Object.keys(cat).length} texts, ${bad} wrong`); process.exit(bad ? 1 : 0);
}
const files = new Set(rest), todo = Object.keys(cat).filter((k) => !(k in tr) && cat[k].some((f) => files.has(f))).slice(0, Number(rest.find((r) => r.startsWith('--first='))?.slice(8)) || undefined);
if (process.stdin.isTTY || !fs.fstatSync(0).size && !fs.fstatSync(0).isFIFO()) { for (const k of todo) console.log(JSON.stringify(k)); process.exit(0); }
const lines = fs.readFileSync(0, 'utf8').split('\n').filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch (e) { console.error(`line ${i + 1}: ${e.message}: ${l.slice(0, 80)}`); process.exit(1); } });
if (lines.length !== todo.length) { console.error(`${lines.length} lines for ${todo.length} texts`); process.exit(1); }
let bad = 0; todo.forEach((k, i) => { const w = wrong(k, lines[i]); if (w) { bad++; console.error(`${i + 1}: ${w}\n  ${k.slice(0, 100)}\n  ${lines[i].slice(0, 100)}`); } else tr[k] = lines[i]; });
fs.writeFileSync(here(`${lang}.json`), JSON.stringify(tr, null, 1) + '\n');
console.log(`${lang}: ${todo.length - bad} added, ${bad} refused, ${Object.keys(tr).length} of ${Object.keys(cat).length}`);
