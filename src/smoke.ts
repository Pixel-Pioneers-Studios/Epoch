/** Smoke from something big that is burning: a column that can be seen from the other side of a city, dark at its foot and lit by the fire under it. */
import * as THREE from 'three';
import { air } from './air';
import { lakeLight } from './water';

/** Puffs in each column. */
const PUFFS = 26;

/** One mesh for every column, so it is one draw however many there are. Each puff is a sheet facing the eye, and climbs on the air's own clock. */
export class Smoke {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(at: THREE.Vector3[]) {
    const geo = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(2, 2), n = at.length * PUFFS;
    geo.index = sheet.index;
    geo.setAttribute('position', sheet.attributes.position);
    const foot = new Float32Array(n * 3), seed = new Float32Array(n * 2);
    at.forEach((p, i) => {
      for (let k = 0; k < PUFFS; k++) {
        const j = i * PUFFS + k;
        foot.set([p.x, p.y, p.z], j * 3);
        seed.set([(k + i * 0.37) / PUFFS, ((k * 0.618034 + i * 0.29) % 1)], j * 2);
      }
    });
    geo.setAttribute('foot', new THREE.InstancedBufferAttribute(foot, 3));
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 2));
    geo.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: air.uTime, uSunDir: air.uSunDir, uSunLight: lakeLight.sun, uSkyLight: lakeLight.sky,
        uFog: { value: new THREE.Color() }, uFogNear: { value: 1 }, uFogFar: { value: 100 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 foot; attribute vec2 seed;
        uniform float uTime;
        varying vec2 vP; varying float vU, vR, vD, vNear; varying vec3 vSide, vEye;
        void main() {
          float u = fract(seed.x + uTime * 0.017), r = seed.y;
          // Straight up while it is hot, then over with the wind; wider all the way.
          float size = mix(0.9, 7.5, pow(u, 0.8)) * (0.8 + 0.4 * r) * smoothstep(0.0, 0.05, u);
          float a = r * 40.0 + u * 2.0, off = 0.35 + u * 3.2;
          vec3 c = foot + vec3(cos(a) * off + u * u * 17.0, 0.5 + 31.0 * pow(u, 0.85), sin(a) * off + u * u * 5.0);
          c.x += sin(uTime * 0.5 + u * 9.0) * u * 0.8;
          vec3 eye = normalize(cameraPosition - c), side = normalize(cross(vec3(0.0, 1.0, 0.0), eye)), up = cross(eye, side);
          float spin = (r - 0.5) * 2.4 * u + r * 6.28, s = sin(spin), k = cos(spin);
          vec2 q = vec2(position.x * k - position.y * s, position.x * s + position.y * k);
          vP = position.xy; vU = u; vR = r; vSide = side * q.x + up * q.y; vEye = eye;
          vec3 w = c + vSide * size;
          vD = distance(cameraPosition, w);
          vNear = smoothstep(size * 0.6, size * 0.6 + 5.0, distance(cameraPosition, c));
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFogNear, uFogFar; uniform vec3 uSunDir, uSunLight, uSkyLight, uFog;
        varying vec2 vP; varying float vU, vR, vD, vNear; varying vec3 vSide, vEye;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y); }
        void main() {
          float d = length(vP);
          if (d > 1.0) discard;
          // Rolls: the edge is eaten away by noise that turns over slowly as it climbs.
          vec2 p = vP * 1.9 + vR * 37.0 + vec2(0.0, -uTime * 0.11);
          float b = n(p) * 0.52 + n(p * 2.2 + uTime * 0.05) * 0.3 + n(p * 4.7) * 0.18;
          float al = smoothstep(0.12, 0.75, (1.0 - d) * 1.25 + (b - 0.5) * 1.3);
          al *= mix(0.62, 0.26, smoothstep(0.0, 0.7, vU)) * (1.0 - smoothstep(0.62, 1.0, vU)) * vNear;
          if (al < 0.004) discard;
          // A ball of it, lit from the sun's side, darker underneath and in its folds.
          vec3 nrm = normalize(vSide + vEye * sqrt(max(0.0, 1.0 - d * d)) + (b - 0.5) * 0.8);
          float lit = 0.35 + 0.65 * max(0.0, dot(nrm, uSunDir) * 0.6 + 0.4);
          vec3 soot = mix(vec3(0.05, 0.045, 0.042), vec3(0.27, 0.25, 0.235), smoothstep(0.0, 0.55, vU)) * (0.65 + 0.7 * b);
          vec3 c = soot * (uSunLight * lit * max(0.0, uSunDir.y + 0.25) * 0.32 + uSkyLight * (0.24 + 0.1 * nrm.y));
          c += vec3(1.0, 0.3, 0.05) * exp(-vU * 26.0) * (0.25 + 0.75 * b) * 0.8;
          c = mix(c, uFog, smoothstep(uFogNear, uFogFar, vD));
          gl_FragColor = vec4(c, al);
        }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** The haze between you and it, as everything else has it. */
  air(fog: THREE.Fog): void {
    const u = this.mat.uniforms;
    u.uFog.value.copy(fog.color); u.uFogNear.value = fog.near; u.uFogFar.value = fog.far;
  }
}
