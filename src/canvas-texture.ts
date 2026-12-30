import * as THREE from 'three';

/**
 * A texture from a 2D canvas with see-through parts. Use it for every such canvas, not `new THREE.CanvasTexture`.
 *
 * Safari/WebKit dithers canvas gradients and keeps the canvas premultiplied, so a soft edge can hold a pixel whose
 * colour is one step above its alpha (5 red at alpha 4), which is not a valid premultiplied pixel. Uploading it the way
 * three does (not premultiplied) divides by alpha on the GPU, and WebKit wraps the result instead of clamping it:
 * 5/4 of 255 comes out as 62, so that pixel turns a saturated red, green, blue or magenta. These showed as coloured
 * speckles in the cave's floor pool. Reading the pixels back and writing them again clamps every one into range and
 * changes nothing else, so the texture looks as it did and uploads clean. Chrome never holds such pixels.
 */
export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const g = c.getContext('2d')!;
  g.putImageData(g.getImageData(0, 0, c.width, c.height), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.userData.settled = true; // for the 21-look check
  return t;
}
