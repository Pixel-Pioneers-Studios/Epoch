import * as THREE from 'three';

/**
 * The light and air everything stands in: where the sun or moon is, how the haze glows toward it, morning mist.
 * game.updateLighting() sets these once a frame; the sky, the water and every surface read the same ones, so the far
 * hills fade into exactly the sky behind them.
 */
export const air = {
  /** Toward the sun, or the moon at night (the one the light comes from). */
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.45) },
  /** Light the haze picks up when you look toward the sun. */
  uGlow: { value: new THREE.Color(0, 0, 0) },
  /** Mist lying in low ground, 0..1. */
  uMist: { value: 0 },
  uTime: { value: 0 },
  /** Where you are (chest height); w is 1 while trees in front of you should thin out, so you are never lost behind one. */
  uYou: { value: new THREE.Vector4() },
  /** While you talk: where you are (chest height), w 1. uYou is then the one you talk to; only what stands between the camera and one of you fades. */
  uTalk: { value: new THREE.Vector4() },
};

/** GLSL: the colour of the haze looking along `dir`, and `hazed`, a colour seen through `dist` metres of it. */
export const AIR_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uGlow;
uniform float uMist;
vec3 airColor(vec3 haze, vec3 dir) {
  float s = max(0.0, dot(dir, uSunDir) * 0.5 + 0.5);
  return haze + uGlow * (pow(s, 6.0) * 0.45 + pow(s, 40.0) * 0.55);
}
/** How much mist is between the eye and a point (it lies below a few metres, and is thickest on the ground). */
float mistAt(vec3 eye, vec3 p) {
  float d = distance(eye, p), low = exp(-max(0.0, p.y + 1.2) * 0.22), by = exp(-max(0.0, eye.y + 1.2) * 0.22);
  return (1.0 - exp(-d * 0.028 * uMist * (low + by) * 0.5)) * uMist;
}
`;
