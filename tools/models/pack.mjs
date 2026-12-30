// Shrinks public/models/*.glb for the shipped build with gltfpack (meshoptimizer): meshopt-compressed geometry, vertex
// colours kept (they hold the baked occlusion). The source files are untouched; packed copies go to
// node_modules/.cache/epoch-models and are reused while the source and these settings are the same.
// Flags: -cc meshopt compression; -kn -km -ke keep named nodes (the rigs are driven by name), named materials and extras;
// -kv keep colours that gltfpack sees as unused (the city kit's code reads them); -vtf float texture coordinates (quantized ones come with a KHR_texture_transform that the code, which clones geometry, loses: the skin and leaf pictures came out wrong); -vpf float positions (no node scale for code that reads geometry, and no stepping on faces and hands).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const FLAGS = ['-cc', '-kn', '-km', '-ke', '-kv', '-vpf', '-vtf'];
const root = new URL('../../', import.meta.url).pathname;
const bin = join(root, 'node_modules/.bin/gltfpack');

export function packModels(src = join(root, 'public/models'), out = join(root, 'node_modules/.cache/epoch-models')) {
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(src).filter((n) => n.endsWith('.glb'))) {
    const key = createHash('sha256').update(readFileSync(join(src, f))).update(FLAGS.join(' ')).digest('hex').slice(0, 16);
    const stamp = join(out, `${f}.key`);
    if (existsSync(join(out, f)) && existsSync(stamp) && readFileSync(stamp, 'utf8') === key) continue;
    execFileSync(bin, ['-i', join(src, f), '-o', join(out, f), ...FLAGS], { stdio: 'pipe' });
    writeFileSync(stamp, key);
  }
  return out;
}
