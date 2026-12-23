/**
 * Languages without touching the game's own text. The source stays in plain English. As it is compiled, every text that is in the
 * catalog (catalog.json, made by extract.mjs) becomes a call: `You have ${n} spears.` turns into __tr("You have {0} spears.", [n]).
 * A text that has no translation comes out in English, exactly as before.
 *
 * In a translation, {0} is the first value. The English code often picks an ending or a verb itself (`spear${n === 1 ? '' : 's'}`), and that
 * arrives as a value too, so a translation can choose by it: {1?=lanza|s=lanzas}. What matches nothing gets the last choice.
 */
import { parseAst } from 'rolldown/parseAst';
export { format, TIDY } from '../../src/tr.ts';

/** The catalog's key for a text: its values become {0}, {1}... */
export const keyOf = (n) => n.type === 'Literal' ? n.value
  : n.quasis.map((q, i) => (q.value.cooked ?? '').replace(/\{/g, '{{') + (i < n.expressions.length ? `{${i}}` : '')).join('');

/** Every text in a file that could be shown: not a property's name, an import, a type, a tagged template, or something compared with. */
export function texts(code, lang = 'ts') {
  const out = [];
  const walk = (n, parent, field) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x, parent, field); return; }
    if (/^TS(Literal|TemplateLiteral|Type|Interface|Union|Enum|Module)/.test(n.type ?? '') || /^(Import|ExportAll)/.test(n.type ?? '')) {
      if (n.type !== 'ImportExpression') return;
    }
    if (n.type === 'TaggedTemplateExpression') { for (const e of n.quasi.expressions) walk(e, n.quasi, 'expressions'); return; }
    const str = n.type === 'Literal' && typeof n.value === 'string', tpl = n.type === 'TemplateLiteral';
    if (str || tpl) {
      const name = (field === 'key' && !parent.computed) || (parent.type === 'MemberExpression' && field === 'property') || parent.type === 'ImportExpression';
      const compared = (parent.type === 'BinaryExpression' && /^[=!]==?$|^in$/.test(parent.operator)) || (parent.type === 'SwitchCase' && field === 'test');
      // `name: 'cave'` is a name people read, where a plain 'cave' is a kind the code compares: its key is "name=cave".
      const named = str && parent.type === 'Property' && field === 'value' && parent.key.name === 'name' ? `name=${n.value}` : undefined;
      if (!name) out.push({ node: n, key: keyOf(n), named, compared, field, parent });
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], n, k);
  };
  walk(parseAst(code, { lang }), { type: '' }, '');
  return out;
}

/** The compiled file: the texts in `catalog` (a Set of keys) as calls. Line numbers stay as they were. */
export function transform(code, catalog) {
  const edits = [];
  for (const { node: n, key, named, compared } of texts(code)) {
    if (compared) continue;
    const lines = (a, b) => '\n'.repeat(code.slice(a, b).split('\n').length - 1);
    if (named && catalog.has(named)) { edits.push([n.start, n.end, `__tr(${JSON.stringify(named)}, [], ${JSON.stringify(key)})`]); continue; }
    if (!catalog.has(key)) continue;
    if (n.type === 'Literal' || !n.expressions.length) { edits.push([n.start, n.end, `__tr(${JSON.stringify(key)}${lines(n.start, n.end)})`]); continue; }
    // Only the words between the values are replaced, so texts inside the values are handled by themselves.
    // The words before value i run up to and including its "${", and those after it begin at the "}".
    const open = n.expressions.map((e, i) => code.indexOf('${', n.quasis[i].end - 2) + 2);
    const close = n.expressions.map((e, i) => code.lastIndexOf('}', n.quasis[i + 1].start));
    edits.push([n.start, open[0], `__tr(${JSON.stringify(key)}, [${lines(n.start, open[0])}(`]);
    for (let i = 1; i < open.length; i++) edits.push([close[i - 1], open[i], `), ${lines(close[i - 1], open[i])}(`]);
    edits.push([close.at(-1), n.end, `)]${lines(close.at(-1), n.end)})`]);
  }
  if (!edits.length) return null;
  edits.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [a, b, s] of edits) {
    if (a < at) throw new Error(`overlapping texts at ${a}: ${code.slice(a, a + 60)}`);
    out += code.slice(at, a) + s; at = b;
  }
  return out + code.slice(at);
}
