import * as THREE from 'three';

/**
 * The picture that leaves and needles are cut out of (art/foliage.py renders it from modelled twigs): R = brightness,
 * averaging a half; G, B = which way each leaf faces across and up its card; A = where there is a leaf.
 *
 * It comes out of props.glb as two squares side by side, the second holding A, because decoding a picture with clear
 * parts throws away the colour under them. The smaller sizes are made here: plain averaging would leave fewer and fewer
 * pixels above the cutting line, and trees would go bald with distance, so each size is scaled to keep as much leaf as the first.
 */
export const leafMap = new THREE.DataTexture(new Uint8Array(4), 1, 1);

/** Where alpha is cut. */
export const LEAF_CUT = 0.5;
/** The cells of the picture (u0, v0, u1, v1 from the top left): each keeps its own share of leaf. */
const CELLS = [[0, 0, 0.5, 1], [0.5, 0, 1, 0.5], [0.5, 0.5, 1, 1]];

export function setLeafPicture(image: CanvasImageSource & { width: number; height: number }): void {
  const N = image.height, c = document.createElement('canvas');
  c.width = N * 2; c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(image, 0, 0);
  const a = x.getImageData(0, 0, N, N).data, b = x.getImageData(N, 0, N, N).data;
  const first = new Uint8Array(N * N * 4);
  for (let i = 0; i < first.length; i += 4) { first[i] = a[i]; first[i + 1] = a[i + 1]; first[i + 2] = a[i + 2]; first[i + 3] = b[i]; }

  cutMips(leafMap, first, N, CELLS, 8);
}

/** Give `tex` the picture `first` (N x N, RGBA) and smaller sizes of it, each keeping every cell's share of alpha above the cut. */
export function cutMips(tex: THREE.DataTexture, first: Uint8Array, N: number, cells: number[][], levels: number): void {
  const cut = LEAF_CUT * 255;
  const share = (d: Float32Array | Uint8Array, n: number, cell: number[], k: number) => {
    let over = 0, all = 0;
    for (let y = cell[1] * n; y < cell[3] * n; y++) for (let i = cell[0] * n; i < cell[2] * n; i++) { all++; if (d[(y * n + i) * 4 + 3] * k > cut) over++; }
    return over / all;
  };
  const want = cells.map((q) => share(first, N, q, 1));
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: first, width: N, height: N }];
  let from: Float32Array = new Float32Array(first);
  for (let n = N >> 1, l = 1; n >= 4 && l < levels; n >>= 1, l++) {
    const to = new Float32Array(n * n * 4), w = n * 2;
    for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) {
      const o = (y * n + i) * 4, p = [(y * 2 * w + i * 2) * 4, (y * 2 * w + i * 2 + 1) * 4, ((y * 2 + 1) * w + i * 2) * 4, ((y * 2 + 1) * w + i * 2 + 1) * 4];
      for (let k = 0; k < 4; k++) to[o + k] = (from[p[0] + k] + from[p[1] + k] + from[p[2] + k] + from[p[3] + k]) / 4;
    }
    const out = new Uint8Array(to.length);
    for (let i = 0; i < to.length; i++) out[i] = to[i];
    cells.forEach((q, j) => {
      let lo = 0.25, hi = 8;
      for (let s = 0; s < 12; s++) { const k = (lo + hi) / 2; if (share(to, n, q, k) < want[j]) lo = k; else hi = k; }
      for (let y = q[1] * n; y < q[3] * n; y++) for (let i = q[0] * n; i < q[2] * n; i++) { const o = (y * n + i) * 4 + 3; out[o] = Math.min(255, to[o] * hi); }
    });
    mips.push({ data: out, width: n, height: n });
    from = to;
  }
  tex.image = mips[0] as unknown as typeof tex.image;
  tex.mipmaps = mips as unknown as typeof tex.mipmaps;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
}

/** Make a Lambert material one that is cut out of the picture. Shadows are cut the same way (three.js sees map and alphaTest). */
export function leafy<T extends THREE.MeshLambertMaterial>(m: T): T {
  m.map = leafMap;
  m.alphaTest = LEAF_CUT;
  m.side = THREE.DoubleSide;
  return m;
}
