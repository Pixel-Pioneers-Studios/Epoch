import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { packModels } from './tools/models/pack.mjs';
import languages from './tools/i18n/vite.mjs';

// Every model's size (for the loading bar) and a fingerprint of its contents, so a copy kept on the player's computer
// is used for as long as it is the same file, and no longer (src/loading.ts). A build ships the meshopt-packed copies
// (tools/models/pack.mjs, a few times smaller); the dev server serves the source files as they are.
// EPOCH_PACKED=1 does the same in dev, to check the packed models in the playtest harness.
const packed = process.argv.includes('build') || process.env.EPOCH_PACKED === '1';
const dir = packed ? new URL(`file://${packModels()}/`) : new URL('./public/models/', import.meta.url);
const models = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => {
  const data = readFileSync(new URL(f, dir));
  return [f, { size: data.length, hash: createHash('sha256').update(data).digest('hex').slice(0, 12) }];
}));

// GitHub Pages serves this project at /Epoch/, not the domain root.
export default defineConfig({
  base: '/Epoch/',
  plugins: [languages(), {
    // The CrazyGames build (EPOCH_CRAZY=1) names no other host, not even in the share-card meta tag.
    name: 'crazy-html',
    transformIndexHtml: (html) => process.env.EPOCH_CRAZY === '1' ? html.replace(/^.*og:image.*\n/m, '') : html,
    // Nor does the changelog in its About sheet: lines that name itch.io or GitHub are left out of the bundle.
    enforce: 'pre',
    load(id) {
      if (process.env.EPOCH_CRAZY !== '1' || !id.endsWith('CHANGELOG.md?raw')) return;
      const md = readFileSync(id.slice(0, -4), 'utf8').split('\n').filter((l) => !/itch|github/i.test(l)).join('\n');
      return `export default ${JSON.stringify(md)};`;
    },
  }, {
    name: 'packed-models',
    configureServer(server) {
      if (process.env.EPOCH_PACKED !== '1') return;
      server.middlewares.use((req, res, next) => {
        const m = /\/models\/([\w-]+\.glb)(\?|$)/.exec(req.url ?? '');
        if (!m || !(m[1] in models)) return next();
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.end(readFileSync(new URL(m[1], dir)));
      });
    },
    writeBundle(o) { for (const f of Object.keys(models)) copyFileSync(new URL(f, dir), `${o.dir}/models/${f}`); },
  }],
  // EPOCH_ITCH=1 (npm run build:itch) is the build for itch.io: the same game, plus a link to its page there.
  // EPOCH_CRAZY=1 (npm run build:crazygames) is the build for CrazyGames: no links off the site, no 9-10 px text.
  define: {
    __MODELS__: JSON.stringify(models), __ITCH__: JSON.stringify(process.env.EPOCH_ITCH === '1'),
    __CRAZY__: JSON.stringify(process.env.EPOCH_CRAZY === '1'),
  },
});
