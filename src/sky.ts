import * as THREE from 'three';
import { air, AIR_GLSL } from './air';

/**
 * The sky: a gradient that meets the haze at the horizon, the sun and the glow round it, drifting clouds lit from
 * where the sun is, and at night the moon, the stars and the Milky Way. All worked out per pixel; no pictures.
 * `SKY_GLSL` is shared with the lake (water.ts), which mirrors the same sky.
 */
export const skyU = {
  /** Straight up, and the band above the haze. */
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  /** The colour of the sun's disc, 0 when it is down. */
  uDisc: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() },
  uCloudDark: { value: new THREE.Color() },
  /** How much of the sky is clouded, 0..1. */
  uCover: { value: 0.45 },
  /** 0 by day, 1 in full night. */
  uNight: { value: 0 },
  /** The haze: the same colour as the fog. */
  uHaze: { value: new THREE.Color() },
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uHorizon, uDisc, uCloudLit, uCloudDark, uHaze, uMoonDir;
uniform float uCover, uNight, uTime;
float skyHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float skyNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float skyFbm(vec2 p, int oct) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < oct; i++) { v += a * skyNoise(p); p = TURN * p + 3.1; a *= 0.5; }
  return v;
}
float cloudAt(vec2 p, int oct) {
  vec2 warp = vec2(skyNoise(p * 0.7 + 8.0), skyNoise(p * 0.7 - 4.0)) * 0.9;
  return skyFbm(p + warp, oct);
}
/** The sky looking along \`d\`. \`sharp\`: with clouds in full, stars and the sun's disc (the lake does without). */
vec3 skyColor(vec3 d, bool sharp) {
  float y = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - y, 2.6));
  c = mix(uHaze, c, smoothstep(0.0, 0.22, y));
  c = airColor(c, d);
  if (sharp && uNight > 0.01 && d.y > 0.0) {
    // Stars: one in some cells of a grid laid over the sky, each its own brightness, twinkling a little.
    vec3 a = abs(d);
    vec2 uv = a.y > max(a.x, a.z) ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 7.0 * sign(d.x) : d.xy / a.z + 17.0 * sign(d.z);
    float band = pow(max(0.0, 1.0 - abs(dot(d, normalize(vec3(0.55, 0.35, -0.75)))) * 2.4), 2.0);
    float haze = skyFbm(uv * 3.0, 4);
    c += vec3(0.02, 0.023, 0.035) * band * (0.4 + haze * 1.3) * uNight * smoothstep(0.02, 0.4, y);
    for (int k = 0; k < 2; k++) {
      float n = k == 0 ? 46.0 : 110.0;
      vec2 g = uv * n, id = floor(g) + float(k) * 91.0, o = vec2(skyHash(id), skyHash(id + 41.7)) * 0.7 + 0.15;
      float pick = skyHash(id + 13.1), bright = pow(skyHash(id + 5.9), 4.0);
      float size = k == 0 ? 0.055 : 0.1, r = length(fract(g) - o);
      float tw = 0.8 + 0.2 * sin(uTime * (2.0 + pick * 4.0) + pick * 40.0);
      float on = step(k == 0 ? 0.55 : 0.5 - band * 0.35, pick);
      c += mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.7), skyHash(id + 2.2)) * on * (k == 0 ? 0.12 + bright * 1.6 : 0.05 + bright * 0.2) * tw * smoothstep(size, size * 0.2, r) * uNight * smoothstep(0.02, 0.25, y);
    }
  }
  float md = dot(d, uMoonDir);
  if (uNight > 0.01) {
    c += vec3(0.10, 0.13, 0.2) * (pow(max(0.0, md), 60.0) * 0.5 + pow(max(0.0, md), 900.0)) * uNight;
    if (sharp && md > 0.9994) {
      vec3 mx = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, uMoonDir);
      vec2 p = vec2(dot(d, mx), dot(d, my)) / 0.0335;
      float r = length(p), seas = skyFbm(p * 2.2 + 5.0, 4);
      c = mix(c, vec3(1.5, 1.55, 1.6) * (0.55 + 0.6 * smoothstep(0.62, 0.35, seas)) * sqrt(max(0.15, 1.0 - r * r * 0.7)), smoothstep(1.0, 0.94, r) * uNight);
    }
  }
  float sd = dot(d, uSunDir);
  float disc = sharp ? smoothstep(0.99955, 0.99975, sd) : smoothstep(0.996, 1.0, sd) * 0.25;
  c += uDisc * disc * (1.0 - uNight);
  // Clouds: one layer far above, flattening toward the horizon. Lit by comparing with the cloud a step nearer the sun.
  if (d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.12) * 1.15 + vec2(uTime * 0.006, uTime * 0.0025);
    int oct = sharp ? 6 : 3;
    float n = cloudAt(p, oct), edge = 0.72 - uCover * 0.5;
    float dens = smoothstep(edge, edge + 0.22, n);
    if (dens > 0.002) {
      vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.16;
      float thick = smoothstep(edge, edge + 0.4, cloudAt(p + toSun, 4));
      vec3 cl = mix(uCloudLit, uCloudDark, clamp(thick * 0.8 + dens * 0.25 - 0.1, 0.0, 1.0));
      // Thin edges toward the sun light up.
      cl += uGlow * pow(max(0.0, sd), 12.0) * (1.0 - dens * 0.7) * 1.6;
      c = mix(c, cl, dens * 0.92 * smoothstep(0.015, 0.2, d.y));
    }
  }
  return c;
}
`;

export class Sky {
  readonly mesh: THREE.Mesh;

  constructor(parent: THREE.Object3D) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...air, ...skyU },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          // Turned with the camera but never nearer or further: always just inside the far edge, behind everything.
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = vec4(p.xy, p.w * 0.999999, p.w);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${AIR_GLSL}
        ${SKY_GLSL}
        void main() { gl_FragColor = vec4(skyColor(normalize(vDir), true), 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10; // after everything solid, so only the sky you can see is worked out
    this.mesh.name = 'sky';
    parent.add(this.mesh);
  }
}
