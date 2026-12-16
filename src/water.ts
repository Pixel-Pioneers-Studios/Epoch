import * as THREE from 'three';
import { air, AIR_GLSL } from './air';
import { skyU, SKY_GLSL } from './sky';
import { heightAt, LAKE, RIVER, WATER_Y, WORLD_HALF } from './noise';
import { here } from './place';
import { detail, LAYER } from './textures';

/**
 * The lake. It mirrors the sky (worked out per pixel from sky.ts) and, when you are near enough to tell, the hills,
 * trees and people round it, drawn a second time from under the surface into a small picture. Ripples bend both. It is
 * clear and shallow at the edge and dark in the middle, and ices over in the glacials.
 */
/** How far the water mesh reaches from the lake's middle (the lake changes with the land, so this is asked each time). */
const R = () => LAKE.r + 17;
/** Nearer than this to the shore, the mirror is drawn. */
const NEAR = 70;
const MIRROR = 640;

export class Lake {
  readonly mesh: THREE.Mesh;
  readonly frozen = { value: 0 };
  /** Off: the water mirrors only the sky. */
  mirror = true;
  private mat: THREE.ShaderMaterial;
  private target = new THREE.WebGLRenderTarget(MIRROR, MIRROR, { type: THREE.HalfFloatType });
  /** The mirror is the one picture of its own a lake keeps on the graphics card (the land is being left). */
  dispose(): void { this.target.dispose(); }
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();

  constructor(parent: THREE.Object3D) {
    const big = LAKE.r > 60;
    const geo = new THREE.RingGeometry(0.01, R(), big ? 360 : 72, 40);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    // A sea only needs detail where it meets the land: crowd the rings toward the shore.
    if (big) for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i), p.getZ(i)), f = Math.min(1, d / R()), k = (1 - (1 - f) ** 2.4) / Math.max(1e-4, f);
      p.setXYZ(i, p.getX(i) * k, 0, p.getZ(i) * k);
    }
    const depth = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) depth[i] = WATER_Y - heightAt(LAKE.x + p.getX(i), LAKE.z + p.getZ(i));
    geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...air, ...skyU, uIce: this.frozen, uDetail: { value: detail }, uMirror: { value: this.target.texture }, uMirrorM: { value: new THREE.Matrix4() }, uHas: { value: 0 },
        uSunLight: lakeLight.sun, uSkyLight: lakeLight.sky, uFogNear: { value: 1 }, uFogFar: { value: 100 },
      },
      vertexShader: /* glsl */ `
        attribute float depth;
        uniform mat4 uMirrorM;
        varying vec3 vWorldP; varying float vDepth; varying vec4 vMirror;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorldP = w.xyz; vDepth = depth; vMirror = uMirrorM * w;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldP; varying float vDepth; varying vec4 vMirror;
        uniform mediump sampler2DArray uDetail;
        uniform sampler2D uMirror;
        uniform float uIce, uHas, uFogNear, uFogFar;
        uniform vec3 uSunLight, uSkyLight;
        ${AIR_GLSL}
        ${SKY_GLSL}
        vec2 slope(vec2 uv) { return texture(uDetail, vec3(uv, ${LAYER.skin}.0)).rg * 2.0 - 1.0; }
        float swell(vec2 p) { return skyNoise(p + uTime * vec2(0.35, 0.22)) + 0.5 * skyNoise(p * 2.3 - uTime * vec2(0.3, 0.45)) + 0.25 * skyNoise(p * 5.1 + uTime * vec2(0.9, -0.6)); }
        void main() {
          if (vDepth < -0.02) discard;
          vec3 toP = vWorldP - cameraPosition;
          float dist = length(toP);
          vec3 v = toP / dist;
          // Ripples: gusts roughen patches of the water and leave others still.
          vec2 p = vWorldP.xz;
          float gust = smoothstep(0.35, 0.75, skyNoise(p * 0.06 + uTime * vec2(0.05, 0.03)));
          float e = 0.12, s0 = swell(p * 0.8);
          vec2 g = vec2(swell((p + vec2(e, 0.0)) * 0.8) - s0, swell((p + vec2(0.0, e)) * 0.8) - s0) / e;
          g *= (0.05 + 0.12 * gust) / (1.0 + dist * 0.015) * (1.0 - uIce) * smoothstep(0.0, 0.5, vDepth + 0.1);
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          float facing = max(0.0, dot(-v, n));
          float fres = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
          vec3 r = reflect(v, n);
          r.y = abs(r.y) + 0.005;
          vec3 mir = skyColor(normalize(r), false);
          if (uHas > 0.0) {
            vec2 uv = vMirror.xy / vMirror.w + g * vec2(0.35, 0.6);
            vec4 m = texture2D(uMirror, clamp(uv, 0.002, 0.998));
            mir = mix(mir, m.rgb / max(m.a, 0.001), m.a * uHas);
          }
          // What the water itself looks like: the bed through the shallows, green-brown, then dark.
          float through = max(0.0, vDepth) / max(0.15, facing);
          vec3 light = uSunLight * max(0.0, uSunDir.y) * 0.3 + uSkyLight * 0.3;
          vec3 body = mix(vec3(0.09, 0.13, 0.085), vec3(0.012, 0.035, 0.038), smoothstep(0.2, 2.6, vDepth)) * light;
          float clear = exp(-through * 1.5);
          vec3 h = normalize(uSunDir - v);
          float glint = pow(max(0.0, dot(n, h)), 420.0) * 30.0;
          // A thin wet line of foam where it laps at the sand.
          float lap = vDepth + 0.015 * sin(uTime * 1.3 + p.x * 1.7 + p.y * 1.1) + 0.07 * (skyNoise(p * 2.3) - 0.5) - 0.045;
          float foam = smoothstep(0.05, 0.0, abs(lap)) * smoothstep(0.3, 0.8, skyNoise(p * 13.0 + uTime * 0.25)) * 0.32 * (1.0 - uIce);
          vec3 c = mix(body, mir, fres) + uSunLight * glint * fres;
          float a = clamp(max(1.0 - clear, fres), 0.0, 1.0);
          c = mix(c, vec3(0.75) * light * 1.6, foam);
          a = max(a, foam) * smoothstep(-0.02, 0.03, vDepth);
          // Ice: pale, cracked, with snow blown over it.
          if (uIce > 0.001) {
            vec4 cr = texture(uDetail, vec3(p * 0.07, ${LAYER.rock}.0));
            float drift = smoothstep(0.35, 0.7, skyNoise(p * 0.35) * 0.7 + skyNoise(p * 1.1) * 0.3);
            vec3 ice = mix(vec3(0.34, 0.5, 0.58) * (0.6 + 0.8 * cr.b), vec3(0.85, 0.9, 0.95), drift) * light * 1.9 + mir * fres * 0.5 * (1.0 - drift);
            c = mix(c, ice, uIce); a = mix(a, 1.0, uIce);
          }
          float fogK = max(smoothstep(uFogNear, uFogFar, dist), mistAt(cameraPosition, vWorldP));
          c = mix(c, airColor(uHaze, v), fogK);
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true, depthWrite: false, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(LAKE.x, WATER_Y, LAKE.z);
    parent.add(this.mesh);
    if (here.river) parent.add((this.river = this.buildRiver()));
  }

  private river: THREE.Mesh | null = null;

  /** The river: a ribbon of the same water, left out where the lake already covers it. */
  private buildRiver(): THREE.Mesh {
    const W = RIVER.half + 5, across = 12, long = 260;
    const geo = new THREE.PlaneGeometry(1, 1, across, long).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, depth = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) * WORLD_HALF * 2, x = RIVER.x(z) + p.getX(i) * 2 * W;
      p.setXYZ(i, x, 0, z);
      depth[i] = Math.hypot(x - LAKE.x, z - LAKE.z) < R() - 1 ? -1 : WATER_Y - heightAt(x, z);
    }
    geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, this.mat);
    m.position.y = WATER_Y;
    return m;
  }

  /** Draw the mirror for this camera, if the lake is in view and close. `hide`: things not worth mirroring. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[]): void {
    const fog = scene.fog as THREE.Fog, u = this.mat.uniforms;
    u.uFogNear.value = fog.near; u.uFogFar.value = fog.far;
    let d = Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z) - LAKE.r;
    if (this.river) d = Math.min(d, Math.abs(camera.position.x - RIVER.x(camera.position.z)) - RIVER.half);
    u.uHas.value = 0;
    if (!this.mirror || d > NEAR || camera.position.y < WATER_Y + 0.05) return;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!this.frustum.intersectsObject(this.mesh) && !(this.river && this.frustum.intersectsObject(this.river))) return;
    // Fades in with distance so it does not appear all at once.
    u.uHas.value = Math.min(1, (NEAR - d) / 15) * (1 - this.frozen.value * 0.7);

    // The camera, upside down below the water.
    const c = this.cam;
    const e = camera.matrixWorld.elements;
    c.matrixWorld.copy(camera.matrixWorld);
    c.matrixWorld.premultiply(this.m.makeScale(1, -1, 1));
    c.matrixWorld.elements[13] = 2 * WATER_Y - e[13];
    // Flip the picture's own left-right too, so triangles keep their winding.
    c.matrixWorld.multiply(this.m.makeScale(-1, 1, 1));
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
    c.near = camera.near; c.far = camera.far;
    c.projectionMatrix.copy(camera.projectionMatrix);
    u.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Cut off everything below the water (an oblique near plane: Lengyel's method, as in three.js's Reflector).
    this.plane.set(new THREE.Vector3(0, 1, 0), -(WATER_Y - 0.03)).applyMatrix4(c.matrixWorldInverse);
    const P = c.projectionMatrix.elements, pl = this.plane, cl = this.clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const q = new THREE.Vector4((Math.sign(cl.x) + P[8]) / P[0], (Math.sign(cl.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
    cl.multiplyScalar(2 / cl.dot(q));
    P[2] = cl.x; P[6] = cl.y; P[10] = cl.z + 1; P[14] = cl.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const was = hide.map((o) => o.visible), bg = scene.background, auto = renderer.shadowMap.autoUpdate, target = renderer.getRenderTarget();
    for (const o of hide) o.visible = false;
    this.mesh.visible = false;
    if (this.river) this.river.visible = false;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    const a = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(a);
    renderer.shadowMap.autoUpdate = auto;
    scene.background = bg;
    this.mesh.visible = true;
    if (this.river) this.river.visible = true;
    hide.forEach((o, i) => { o.visible = was[i]; });
  }
}

/** The sun's and the sky's light on the water, set with the rest of the light (game.updateLighting). */
export const lakeLight = { sun: { value: new THREE.Color() }, sky: { value: new THREE.Color() } };
