import * as THREE from 'three';

/**
 * Sovereign's shift (PLAN.md section 4): his human form breaks and, for a moment, what is under it shows. A shader on his
 * body only. `uShift` 0..1 is how far it has gone: cells of skin and hide turn, one by one, to dull plate with cold seams
 * of light, a pale edge runs ahead of them, and bands of him slip sideways. At 0 he draws exactly as anybody else.
 *
 * There is one Sovereign at a time, so the uniforms are shared by every material that has the shift.
 */
export const shiftU = { uShift: { value: 0 }, uShiftT: { value: 0 } };

const VERT_HEAD = /* glsl */ `uniform float uShift; uniform float uShiftT;`;
const VERT = /* glsl */ `
  if (uShift > 0.0) {
    float band = floor(position.y * 16.0);
    float h = fract(sin(band * 91.7 + floor(uShiftT * 14.0) * 13.1) * 43758.5453);
    transformed.x += uShift * (h - 0.5) * 0.07 * step(0.62, h);
  }`;
const FRAG_HEAD = /* glsl */ `uniform float uShift; uniform float uShiftT;`;
const FRAG = /* glsl */ `
  if (uShift > 0.0) {
    vec3 cell = floor(vP * vec3(9.0, 11.0, 9.0));
    float n = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float edge = uShift * 0.9 - n; // at its height a tenth of the man is still there
    float plate = step(0.0, edge);
    vec2 g = abs(fract(vec2(vP.y * 13.0, (vP.x + vP.z) * 13.0)) - 0.5);
    float seam = smoothstep(0.465, 0.495, max(g.x, g.y));
    float lum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
    vec3 steel = vec3(0.10, 0.11, 0.13) * (0.5 + lum) + seam * vec3(0.10, 0.15, 0.18);
    float burn = (1.0 - smoothstep(0.0, 0.04, abs(edge))) * (0.5 + 0.5 * sin(uShiftT * 40.0 + vP.y * 60.0)) * 0.8;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, steel, plate) + burn * vec3(0.45, 0.55, 0.62);
  }`;

/** Give `m` the shift, on top of whatever its shader already does. */
export function withShift<T extends THREE.Material>(m: T): T {
  const base = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms.uShift = shiftU.uShift;
    sh.uniforms.uShiftT = shiftU.uShiftT;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FRAG}`);
  };
  m.customProgramCacheKey = () => key() + ':shift';
  m.userData.shift = true;
  return m;
}
