/**
 * Collects every text a player can read into tools/i18n/catalog.json: { text: [files it is in] }, in story order (file, then line).
 *   node tools/i18n/extract.mjs          write it, and say what is new, gone, or used in a comparison
 *   node tools/i18n/extract.mjs --dry    only say
 */
import fs from 'node:fs';
import { texts } from './core.mjs';
const OUT = new URL('./catalog.json', import.meta.url), SKIP = new URL('./skip.json', import.meta.url);
const skip = new Set(fs.existsSync(SKIP) ? JSON.parse(fs.readFileSync(SKIP, 'utf8')) : []);
const WORDS = new URL('./es.words.json', import.meta.url), decided = fs.existsSync(WORDS) ? JSON.parse(fs.readFileSync(WORDS, 'utf8')).source : {};
const NOT = /^(playtest|surface|shaders?|synth|noise|tr|lang|es|boot)\.ts$/;
const bare = (t) => t.replace(/<[^>]*>/g, ' ').replace(/\{\d+\}/g, ' ').trim();
/** Words for a person, not a selector, a colour, a shader or a name used by the code. */
const phrase = (t) => { const b = bare(t); return /\p{L}{2,}/u.test(b) && / /.test(bare(t).trim() + (/\{\d+\}/.test(t) ? ' ' : '')) && !/;(?! \p{L})|[{}]|=>|\brgba?\(|\d(px|vh|ms|em)\b|^[#.][\w-]+|\bvec[234]\b|gl_|^M ?-?\d/u.test(b)
  && (/[.!?…"”:)]$/.test(b) || /^[A-Z“"'(]/.test(b) || /<(b|i|kbd|small|br)\b/.test(t) || b.split(/\s+/).length > 2); };
const cat = new Map(), words = new Map(), compared = [];
for (const f of fs.readdirSync('src').filter((f) => f.endsWith('.ts') && !NOT.test(f)).sort()) {
  const code = fs.readFileSync('src/' + f, 'utf8');
  for (const t of texts(code)) {
    if (skip.has(t.key) || (t.key in decided && !t.compared)) continue;
    const into = phrase(t.key) ? cat : /^[A-Z][a-zé]+$/.test(t.key) ? words : null;
    if (!into) continue;
    if (t.compared) { compared.push(`${f}: ${t.key}`); continue; }
    (into.get(t.key) ?? into.set(t.key, new Set()).get(t.key)).add(f);
  }
}
const obj = Object.fromEntries([...cat].map(([k, v]) => [k, [...v]]));
const was = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const count = (o) => Object.keys(o).reduce((n, k) => n + bare(k).split(/\s+/).length, 0);
console.log(`${cat.size} texts, ${count(obj)} words; ${Object.keys(obj).filter((k) => !(k in was)).length} new, ${Object.keys(was).filter((k) => !(k in obj)).length} gone`);
console.log(`single words to decide on (${words.size}): ${[...words].map(([k, v]) => `${k}[${[...v].map((x) => x.replace('.ts', '')).join(',')}]`).join(' ')}`);
console.log(`compared in code (${compared.length}): ${compared.join(' · ')}`);
if (!process.argv.includes('--dry')) fs.writeFileSync(OUT, JSON.stringify(obj, null, 1) + '\n');
