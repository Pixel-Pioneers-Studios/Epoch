/** The build step: every text of the game that is in the catalog becomes a call that answers in the player's language (src/lang.ts). */
import fs from 'node:fs';
import { transform } from './core.mjs';

const J = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));

export default function languages() {
  const keys = new Set([...Object.keys(J('./catalog.json')), ...Object.keys(J('./es.words.json').source)]);
  return {
    name: 'epoch-languages',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/[\w-]+\.ts$/.test(id) || /\/src\/(playtest|tr|lang|es|boot|settings|noise|surface|synth|shaders?)\.ts$/.test(id)) return null;
      const out = transform(code, keys);
      return out ? { code: out, map: null } : null;
    },
  };
}
