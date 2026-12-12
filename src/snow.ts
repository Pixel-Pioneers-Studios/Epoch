import * as THREE from 'three';

/**
 * Snow for the ice ages. One shared uniform, the snow line (world Y): ground, rocks, trees and roofs above it turn
 * white where they face up. 1000 means no snow at all, and the shaders skip the work.
 */
export const snowLine = { value: 1000 };

/** GLSL: `snowCover(worldPos, upness)` in 0..1. Needs `uSnowLine`. */
export const SNOW_GLSL = /* glsl */ `
uniform float uSnowLine;
float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), u.x), mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float snowCover(vec3 p, float up) {
  if (uSnowLine > 500.0) return 0.0;
  float n = snowNoise(p.xz * 0.12) * 5.0 + snowNoise(p.xz * 0.7) * 1.2 - 3.1;
  return smoothstep(uSnowLine - 1.5, uSnowLine + 1.5, p.y + n) * smoothstep(0.25, 0.6, up);
}
`;

/** Patch a Lambert material so it takes snow. Costs nothing visible while the snow line is off. */
export function snowy<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnowLine = snowLine;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowP;\nvarying float vSnowUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 sp = vec4(transformed, 1.0);
          vec3 sn = objectNormal;
          #ifdef USE_INSTANCING
            sp = instanceMatrix * sp;
            sn = mat3(instanceMatrix) * sn;
          #endif
          vSnowP = (modelMatrix * sp).xyz;
          vSnowUp = normalize(mat3(modelMatrix) * sn).y;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowP;\nvarying float vSnowUp;\n' + SNOW_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), snowCover(vSnowP, vSnowUp));');
  };
  m.customProgramCacheKey = () => 'snowy';
  return m;
}

/** Falling snow in a box around a point, for the coldest stretches of the time skip. */
export class Snowfall {
  private points: THREE.Points;
  private pos: Float32Array;
  private mat: THREE.PointsMaterial;
  private static N = 2600;
  private static W = 120;
  private static H = 45;

  constructor(parent: THREE.Object3D) {
    const { N, W, H } = Snowfall;
    this.pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * W;
      this.pos[i * 3 + 1] = Math.random() * H;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * W;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    // A soft round flake, not a square.
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const cx = cv.getContext('2d')!, grad = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, 32, 32);
    this.mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    parent.add(this.points);
  }

  /** amount 0..1; the flakes are kept in a box centred on `center`. */
  update(dt: number, amount: number, center: THREE.Vector3): void {
    this.points.visible = amount > 0.01;
    if (!this.points.visible) return;
    this.mat.opacity = 0.85 * amount;
    const { N, W, H } = Snowfall, p = this.pos;
    this.points.position.set(center.x, center.y - 2, center.z);
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      p[j + 1] -= (2.5 + (i % 7) * 0.35) * dt;
      p[j] += Math.sin(p[j + 1] * 0.4 + i) * dt * 0.8 + dt * 1.2;
      if (p[j + 1] < 0) p[j + 1] += H;
      if (p[j] > W / 2) p[j] -= W;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
