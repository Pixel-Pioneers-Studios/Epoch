import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import languages from './tools/i18n/vite.mjs';

// Every model's size (for the loading bar) and a fingerprint of its contents, so a copy kept on the player's computer
// is used for as long as it is the same file, and no longer (src/loading.ts).
const dir = new URL('./public/models/', import.meta.url);
const models = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => {
  const data = readFileSync(new URL(f, dir));
  return [f, { size: data.length, hash: createHash('sha256').update(data).digest('hex').slice(0, 12) }];
}));

// GitHub Pages serves this project at /Epoch/, not the domain root.
export default defineConfig({
  base: '/Epoch/',
  plugins: [languages()],
  // EPOCH_ITCH=1 (npm run build:itch) is the build for itch.io: the same game, plus a link to its page there.
  define: { __MODELS__: JSON.stringify(models), __ITCH__: JSON.stringify(process.env.EPOCH_ITCH === '1') },
});
