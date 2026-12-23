/** Offline check of the build step on the real source: `node tools/i18n/test.mjs`. Changes nothing. */
import fs from 'node:fs';
import { parseAst } from 'rolldown/parseAst';
import { texts, transform, format, keyOf, TIDY } from './core.mjs';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('✗', m); } };
ok(format('{0} lanza{1?=|s=s}', [2, 's']) === '2 lanzas' && format('{0} lanza{1?=|s=s}', [1, '']) === '1 lanza', 'choices');
ok(format('{{a} {0}', ['$&']) === '{a} $&', 'braces and special characters');
// The same small program, run as it is and through the step, must give the same text.
const prog = 'const n = 3, who = "Ka"; const o = { "Not a text": 1 };\nreturn [`${who} has ${n} spear${n === 1 ? "" : "s"}, and ${n > 2 ? `gives you ${n - 1}: "Take \\`them\\`, { all }"` : "keeps it"}.\nThen sleeps.`, "It\'s \\u201cnight\\u201d", who === "Ka", o["Not a text"], `${n}`].join("|")';
const wrap = (c) => `function f() {\n${c}\n}`;
const all = new Set(texts(wrap(prog)).map((t) => t.key));
const run = (c) => new Function('__tr', c + '\nreturn f();')((k, v) => format(k, v));
ok(run(wrap(prog)) === run(transform(wrap(prog), all)), 'same output:\n' + run(wrap(prog)) + '\n' + run(transform(wrap(prog), all)));
ok(TIDY.es('Ka y Iska van a el almacén de el pueblo, de El Valle, y Ianthe') === 'Ka e Iska van al almacén del pueblo, de El Valle, y Ianthe', TIDY.es('Ka y Iska van a el almacén de el pueblo, de El Valle, y Ianthe'));
ok(format('{0} {1?cave=x|=y}', ['cave', 'cave'], { cave: 'cueva' }) === 'cueva x', 'words inside a sentence');
ok(transform("const a = { kind: 'cave', name: 'cave' };", new Set(['name=cave'])) === "const a = { kind: 'cave', name: __tr(\"name=cave\", [], \"cave\") };", 'only the name');
const J = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')), W = J('./es.words.json'), every = new Set([...Object.keys(J('./catalog.json')), ...Object.keys(W.source)]);
// In English every text must come out as it is written: the key put back together with its values, against the template itself.
const same = (t) => { const q = t.node.quasis; return !q || format(t.key, q.slice(1).map((_, i) => `<${i}>`)) === q.map((x, i) => x.value.cooked + (i < q.length - 1 ? `<${i}>` : '')).join(''); };
let files = 0, calls = 0; const used = new Set();
for (const f of fs.readdirSync('src').filter((f) => f.endsWith('.ts'))) {
  const code = fs.readFileSync('src/' + f, 'utf8'), found = texts(code), keys = every; for (const t of found) { ok(same(t), `${f}: English changed: ${t.key.slice(0, 80)}`); used.add(t.key); if (t.named) used.add(t.named); }
  try {
    const out = transform(code, keys); if (!out) continue;
    parseAst(out, { lang: 'ts' }); files++; calls += out.split('__tr(').length - 1;
    ok(out.split('\n').length === code.split('\n').length, `${f}: line count ${code.split('\n').length} -> ${out.split('\n').length}`);
  } catch (e) { ok(false, `${f}: ${String(e).slice(0, 300)}`); }
}
// The compass words are looked up by their letters: a letter in the catalog would break that (it did: "hacia el undefined").
ok(!transform(fs.readFileSync('src/noise.ts', 'utf8'), every), 'noise.ts would be rewritten: a compass letter is in the catalog');
for (const k of Object.keys(W.source)) ok(used.has(k), `not in the game: ${k}`);
const page = J('./es.page.json'), html = fs.readFileSync('index.html', 'utf8').replace(/&nbsp;/g, '\u00a0').replace(/^[\s\S]*<body>|<(script|style)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '');
for (const x of html.split(/<[^>]*>/)) { const t = x.trim(); if (/\p{L}{2,}/u.test(t) && !/^(WASD|Esc|Tab)$/.test(t)) ok(page[t] ?? J('./es.json')[t] ?? W.source[t], `index.html, no Spanish: ${t}`); }
const es = J('./es.json'); for (const k of every) ok(es[k] ?? W.source[k], `no Spanish: ${k.slice(0, 100)}`);
console.log(`${files} files, ${calls} texts rewritten, ${bad} problems`); process.exit(bad ? 1 : 0);
